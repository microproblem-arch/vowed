import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { test } from 'node:test';
import { INVITATION, createEventFixtures } from './event-fixtures.mjs';
import { changeLocalDatabase, queryLocalDatabase } from './local-supabase.mjs';

const TEST_NUMBER = '60100000000';

// Run this suite on its own. It pauses publishing for everyone for a few seconds, and other suites publish.
test('local business settings', async (t) => {
  const { admin, couple, anonymous, trusted, book, bookAndPublish, readEvent } =
    await createEventFixtures(t, 'settings');
  const [{ whatsapp_number: original, publishing_enabled: publishing }] = await queryLocalDatabase(
    'select whatsapp_number, publishing_enabled from public.cfg_business_setting',
  );
  assert.equal(publishing, true, 'Turn publishing on at Settings before testing locally');
  t.after(() =>
    changeLocalDatabase([
      `update public.cfg_business_setting
         set whatsapp_number = ${original ? `'${original}'` : 'null'}, publishing_enabled = true`,
      `delete from public.aud_activity_log where action = 'setting_updated'
         and (actor_user_id = '${admin.id}'
           or details -> 'before' ->> 'whatsapp_number' = '${TEST_NUMBER}')`,
    ]),
  );
  const save = (client, whatsapp_number) =>
    client.from('cfg_business_setting').update({ whatsapp_number }).eq('id', true).select();
  const shown = async (client) => (await client.rpc('get_whatsapp_number')).data;

  await t.test('an Admin changes the number, and everyone sees the new one', async () => {
    const { data, error } = await save(admin.client, TEST_NUMBER);
    assert.equal(error, null);
    assert.equal(data.length, 1);
    assert.equal(await shown(anonymous), TEST_NUMBER);
    assert.equal(await shown(couple.client), TEST_NUMBER);
    const [entry] = await queryLocalDatabase(
      `select actor_user_id, details -> 'after' ->> 'whatsapp_number' as after
       from public.aud_activity_log where action = 'setting_updated' order by id desc limit 1`,
    );
    assert.deepEqual(entry, { actor_user_id: admin.id, after: TEST_NUMBER });
  });

  await t.test('nobody else can read the settings or change the number', async () => {
    const own = await couple.client.from('cfg_business_setting').select('*');
    assert.deepEqual(own.data, []);
    assert.deepEqual((await save(couple.client, '60199999999')).data, []);
    for (const client of [anonymous, trusted]) {
      assert.equal((await save(client, '60199999999')).error?.code, '42501');
    }
    assert.equal(await shown(anonymous), TEST_NUMBER);
  });

  await t.test('the number needs its country code, and there is only one row', async () => {
    for (const number of ['0123456789', '+60123456789', '60 12', '']) {
      assert.equal((await save(admin.client, number)).error?.code, '23514', number);
    }
    const second = await admin.client.from('cfg_business_setting').insert({ id: true });
    assert.equal(second.error?.code, '42501');
    const removal = await admin.client.from('cfg_business_setting').delete().eq('id', true);
    assert.equal(removal.error?.code, '42501');
  });

  const setPublishing = (client, publishing_enabled) =>
    client.from('cfg_business_setting').update({ publishing_enabled }).eq('id', true).select();
  const publish = (id) => couple.client.rpc('publish_event', { target_event_id: id });

  await t.test('pausing stops new publishing only, and is recorded', async () => {
    const live = await bookAndPublish(couple);
    const draftId = await book(couple, { new_event_name: 'Tandang' });
    const { data } = await setPublishing(admin.client, false);
    assert.equal(data.length, 1);
    assert.equal((await couple.client.rpc('is_publishing_enabled')).data, false);

    // The couple keeps preparing the draft.
    const edit = await couple.client.from('mst_event').update(INVITATION).eq('id', draftId);
    assert.equal(edit.error, null);
    const refused = await publish(draftId);
    assert.equal(refused.status, 409);
    assert.equal(refused.error?.details, 'PUBLISHING_PAUSED');
    const direct = await couple.client
      .from('mst_event')
      .update({ slug: 'around-the-pause', published_at: new Date().toISOString() })
      .eq('id', draftId);
    assert.equal(direct.error?.code, '42501');
    const draft = await readEvent(draftId);
    assert.deepEqual([draft.status, draft.slug], ['draft', null]);
    assert.equal(draft.welcome_message, INVITATION.welcome_message);

    // The published invitation stays open, editable and on the same link.
    const change = await couple.client
      .from('mst_event')
      .update({ welcome_message: 'Jumpa di sana' })
      .eq('id', live.id);
    assert.equal(change.error, null);
    const [seen] = (await anonymous.rpc('get_invitation', { event_slug: live.slug })).data;
    assert.equal(seen.welcome_message, 'Jumpa di sana');
    const guest = {
      event_slug: live.slug,
      guest_name: 'Aina',
      guest_token: randomBytes(32).toString('hex'),
    };
    assert.equal((await anonymous.rpc('join_event', guest)).error, null);
    assert.equal((await publish(live.id)).data, live.slug);

    assert.equal((await setPublishing(admin.client, true)).error, null);
    assert.match((await publish(draftId)).data, /^sofea-irfan-/);

    const entries = await queryLocalDatabase(
      `select actor_user_id, details -> 'before' ->> 'publishing_enabled' as before,
         details -> 'after' ->> 'publishing_enabled' as after
       from public.aud_activity_log where action = 'setting_updated' order by id desc limit 2`,
    );
    assert.deepEqual(entries, [
      { actor_user_id: admin.id, before: 'false', after: 'true' },
      { actor_user_id: admin.id, before: 'true', after: 'false' },
    ]);
  });

  await t.test('only an Admin can pause or allow publishing', async () => {
    assert.deepEqual((await setPublishing(couple.client, false)).data, []);
    for (const client of [anonymous, trusted]) {
      assert.equal((await setPublishing(client, false)).error?.code, '42501');
    }
    assert.equal((await anonymous.rpc('is_publishing_enabled')).error?.code, '42501');
    assert.equal((await couple.client.rpc('is_publishing_enabled')).data, true);
  });
});
