import assert from 'node:assert/strict';
import { test } from 'node:test';
import { createEventFixtures } from './event-fixtures.mjs';
import { changeLocalDatabase, queryLocalDatabase } from './local-supabase.mjs';

const TEST_NUMBER = '60100000000';

test('local business settings', async (t) => {
  const { admin, couple, anonymous, trusted } = await createEventFixtures(t, 'settings');
  const [{ whatsapp_number: original }] = await queryLocalDatabase(
    'select whatsapp_number from public.cfg_business_setting',
  );
  t.after(() =>
    changeLocalDatabase([
      `update public.cfg_business_setting
         set whatsapp_number = ${original ? `'${original}'` : 'null'}`,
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
});
