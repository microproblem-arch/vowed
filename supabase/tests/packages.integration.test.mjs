import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import {
  clientOptions,
  localUrl,
  newPassword,
  queryLocalDatabase,
  readLocalKeys,
} from './local-supabase.mjs';

const DAY_MS = 24 * 60 * 60 * 1000;

test('local package management', async (t) => {
  const { publishableKey, secretKey } = await readLocalKeys();
  const trusted = createClient(localUrl, secretKey, clientOptions);
  const anonymous = createClient(localUrl, publishableKey, clientOptions);
  const runId = randomUUID();
  const userIds = [];

  t.after(async () => {
    // The API never deletes packages or their history, so fixtures are removed in the database.
    await queryLocalDatabase(
      `with fixture as (select id from public.cfg_package where name like '%${runId}')
       delete from public.aud_activity_log where package_id in (select id from fixture) returning id`,
    );
    await queryLocalDatabase(
      `delete from public.cfg_package where name like '%${runId}' returning id`,
    );
    const deletions = await Promise.all(userIds.map((id) => trusted.auth.admin.deleteUser(id)));
    assert.ok(deletions.every(({ error }) => error === null));
  });

  async function signInAs(role) {
    const email = `packages-${role.toLowerCase()}-${runId}@example.test`;
    const password = newPassword();
    const { data, error } = await trusted.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(error, null);
    userIds.push(data.user.id);
    const profile = { user_id: data.user.id, full_name: `Test ${role}`, role };
    assert.equal((await trusted.from('mst_profile').insert(profile)).error, null);

    const client = createClient(localUrl, publishableKey, clientOptions);
    assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
    t.after(() => client.auth.dispose());
    return { client, id: data.user.id };
  }

  const packageNamed = (label, changes = {}) => ({
    name: `${label} ${runId}`,
    price_sen: 5000,
    upload_days: 3,
    retention_days: 14,
    features: ['invitation', 'qr', 'camera', 'gallery_upload', 'download'],
    themes: ['ivory'],
    photo_filters: ['original', 'golden_hour'],
    storage_allocation_gb: 10,
    ...changes,
  });
  const create = (client, row) => client.from('cfg_package').insert(row).select().single();
  async function publicPackage(client, id) {
    const { data, error } = await client.rpc('list_public_packages');
    assert.equal(error, null);
    return data.find((item) => item.id === id);
  }

  const admin = await signInAs('ADMIN');
  const couple = await signInAs('COUPLE');
  const { data: photoPackage, error } = await create(
    admin.client,
    packageNamed('Photo', { printed_invitations: 20 }),
  );
  assert.equal(error, null);

  await t.test('a new package is hidden until an Admin makes it active', async () => {
    assert.equal(photoPackage.status, 'hidden');
    assert.equal(await publicPackage(anonymous, photoPackage.id), undefined);

    for (const [status, isListed] of [
      ['active', true],
      ['inactive', false],
      ['active', true],
    ]) {
      const update = await admin.client
        .from('cfg_package')
        .update({ status })
        .eq('id', photoPackage.id);
      assert.equal(update.error, null);
      assert.equal(Boolean(await publicPackage(anonymous, photoPackage.id)), isListed);
    }
  });

  await t.test('visitors and couples see the storage limit and printed invitations', async () => {
    for (const client of [anonymous, couple.client]) {
      const listed = await publicPackage(client, photoPackage.id);
      assert.equal(listed.price_sen, 5000);
      assert.ok(!listed.features.includes('video'));
      assert.equal(listed.storage_gb, photoPackage.storage_allocation_gb);
      assert.equal(listed.printed_invitations, 20);
      assert.ok(!('storage_allocation_gb' in listed) && !('status' in listed));
    }
  });

  await t.test('an Admin sets how many printed invitations a package includes', async () => {
    const { data: plain, error: plainError } = await create(admin.client, packageNamed('Plain'));
    assert.equal(plainError, null);
    assert.equal(plain.printed_invitations, 0);
    const change = (printed_invitations) =>
      admin.client.from('cfg_package').update({ printed_invitations }).eq('id', plain.id);
    assert.equal((await change(-1)).error?.code, '23514');
    assert.equal((await change(50)).error, null);
    const [record] = await queryLocalDatabase(
      `select details -> 'before' ->> 'printed_invitations' as before,
         details -> 'after' ->> 'printed_invitations' as after
       from public.aud_activity_log where package_id = '${plain.id}' and action = 'package_updated'`,
    );
    assert.deepEqual(record, { before: '0', after: '50' });
  });

  await t.test('only Admins can read or change the package table', async () => {
    assert.equal((await anonymous.from('cfg_package').select('id')).error?.code, '42501');
    assert.equal((await trusted.from('cfg_package').select('id')).error?.code, '42501');
    assert.deepEqual((await couple.client.from('cfg_package').select('id')).data, []);
    for (const client of [anonymous, couple.client, trusted]) {
      assert.equal((await create(client, packageNamed('Couple'))).error?.code, '42501');
    }

    const update = await couple.client
      .from('cfg_package')
      .update({ price_sen: 1 })
      .eq('id', photoPackage.id)
      .select('id');
    assert.deepEqual(update.data, []);
    assert.equal((await publicPackage(anonymous, photoPackage.id)).price_sen, 5000);
  });

  await t.test('packages cannot be deleted and history cannot be read or written', async () => {
    const deletion = await admin.client.from('cfg_package').delete().eq('id', photoPackage.id);
    assert.equal(deletion.error?.code, '42501');

    for (const client of [anonymous, couple.client, admin.client, trusted]) {
      const history = () => client.from('aud_activity_log');
      for (const attempt of [
        history().select('id'),
        history().insert({ action: 'package_created' }),
        history().update({ details: {} }).gt('id', 0),
        history().delete().gt('id', 0),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }
  });

  await t.test('a promotion is shown only while it is running', async () => {
    const daysFromNow = (days) => new Date(Date.now() + days * DAY_MS).toISOString();
    for (const [startsIn, endsIn, expectedPrice] of [
      [-1, 1, 3900],
      [1, 2, null],
      [-2, -1, null],
    ]) {
      const promotion = {
        promo_price_sen: 3900,
        promo_starts_at: daysFromNow(startsIn),
        promo_ends_at: daysFromNow(endsIn),
      };
      const update = await admin.client
        .from('cfg_package')
        .update(promotion)
        .eq('id', photoPackage.id);
      assert.equal(update.error, null);
      const listed = await publicPackage(anonymous, photoPackage.id);
      assert.equal(listed.promo_price_sen, expectedPrice);
      assert.equal(listed.promo_ends_at === null, expectedPrice === null);
    }
  });

  await t.test('no package can offer videos until they are built', async () => {
    const features = ['qr', 'camera', 'video', 'download'];
    const withVideo = packageNamed('Video', { features });
    assert.equal((await create(admin.client, withVideo)).error?.code, '23514');
    const update = await admin.client
      .from('cfg_package')
      .update({ features })
      .eq('id', photoPackage.id);
    assert.equal(update.error?.code, '23514');
  });

  await t.test('PostgreSQL rejects inconsistent packages', async () => {
    for (const changes of [
      { retention_days: 3 },
      { upload_days: -1 },
      { storage_allocation_gb: 0 },
      { price_sen: -1 },
      { name: '  ' },
      { themes: [] },
      { photo_filters: ['cinema'] },
      // Every package includes the QR code and downloads.
      { features: ['invitation', 'qr', 'camera'] },
      { features: ['invitation', 'camera', 'download'] },
      { status: 'archived' },
      { promo_price_sen: 100 },
      { promo_price_sen: 5000, promo_starts_at: '2027-01-01', promo_ends_at: '2027-02-01' },
      { promo_price_sen: 100, promo_starts_at: '2027-02-01', promo_ends_at: '2027-01-01' },
    ]) {
      const result = await create(admin.client, packageNamed('Bad', changes));
      assert.equal(result.error?.code, '23514', JSON.stringify(changes));
    }
    const unknown = await create(admin.client, packageNamed('Bad', { features: ['boomerang'] }));
    assert.equal(unknown.error?.code, '22P02');
    const duplicate = await create(admin.client, packageNamed('Photo'));
    assert.equal(duplicate.error?.code, '23505');
  });

  await t.test('each real change is recorded with its Admin and values', async () => {
    const { data: logged } = await create(admin.client, packageNamed('Logged'));
    for (const price_sen of [6000, 6000]) {
      await admin.client.from('cfg_package').update({ price_sen }).eq('id', logged.id);
    }
    const history = await queryLocalDatabase(
      `select action, actor_user_id, details->'before'->>'price_sen' as before,
              details->'after'->>'price_sen' as after
       from public.aud_activity_log where package_id = '${logged.id}' order by id`,
    );
    assert.deepEqual(history, [
      { action: 'package_created', actor_user_id: admin.id, before: null, after: '5000' },
      { action: 'package_updated', actor_user_id: admin.id, before: '5000', after: '6000' },
    ]);
  });
});
