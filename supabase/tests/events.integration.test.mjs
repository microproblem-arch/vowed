import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { clientOptions, localUrl, queryLocalDatabase, readLocalKeys } from './local-supabase.mjs';

const INVITATION = {
  bride_name: 'Sofea',
  groom_name: 'Irfan',
  start_time: '11:00',
  venue_name: 'Dewan Seri',
  theme: 'ivory',
  welcome_message: 'Jemput datang',
};

const dateFromToday = (days) => {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
};

test('local bookings, events and upgrades', async (t) => {
  const { publishableKey, secretKey } = await readLocalKeys();
  const trusted = createClient(localUrl, secretKey, clientOptions);
  const anonymous = createClient(localUrl, publishableKey, clientOptions);
  const runId = randomUUID();
  const userIds = [];

  t.after(async () => {
    // Events, purchases and history cannot be deleted through the API, so fixtures are removed here.
    const events = `(select id from public.mst_event where package_name like '%${runId}')`;
    const packages = `(select id from public.cfg_package where name like '%${runId}')`;
    for (const statement of [
      `public.aud_activity_log where event_id in ${events} or package_id in ${packages}`,
      `public.trn_event_purchase where event_id in ${events}`,
      `public.cfg_event_storage where event_id in ${events}`,
      `public.mst_event where id in ${events}`,
      `public.cfg_package where id in ${packages}`,
    ]) {
      await queryLocalDatabase(`delete from ${statement} returning 1`);
    }
    const deletions = await Promise.all(userIds.map((id) => trusted.auth.admin.deleteUser(id)));
    assert.ok(deletions.every(({ error }) => error === null));
  });

  async function signInAs(role, label) {
    const email = `events-${label}-${runId}@example.test`;
    const password = randomBytes(24).toString('base64url');
    const { data, error } = await trusted.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(error, null);
    userIds.push(data.user.id);
    const profile = { user_id: data.user.id, full_name: `Test ${label}`, role };
    assert.equal((await trusted.from('mst_profile').insert(profile)).error, null);

    const client = createClient(localUrl, publishableKey, clientOptions);
    assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
    t.after(() => client.auth.dispose());
    return { client, id: data.user.id };
  }

  const admin = await signInAs('ADMIN', 'admin');
  const couple = await signInAs('COUPLE', 'couple');
  const otherCouple = await signInAs('COUPLE', 'other');

  async function createPackage(label, changes = {}) {
    const { data, error } = await admin.client
      .from('cfg_package')
      .insert({
        name: `${label} ${runId}`,
        price_sen: 4900,
        upload_days: 3,
        retention_days: 14,
        features: ['invitation', 'camera'],
        themes: ['ivory'],
        photo_filters: ['original', 'cinema'],
        storage_allocation_gb: 10,
        ...changes,
      })
      .select()
      .single();
    assert.equal(error, null);
    return data;
  }

  const basic = await createPackage('Basic');
  // Better in most ways, but with a shorter upload period and without the cinema filter.
  const premium = await createPackage('Premium', {
    upload_days: 1,
    retention_days: 90,
    features: ['invitation', 'camera', 'video'],
    themes: ['rose'],
    photo_filters: ['original', 'heritage'],
    storage_allocation_gb: 60,
  });

  const bookingFor = (customer, changes = {}) => ({
    target_customer_id: customer.id,
    target_package_id: basic.id,
    new_event_name: 'Sanding',
    new_event_date: dateFromToday(30),
    attendance: 300,
    paid_amount_sen: 4900,
    paid_reference: `REF-${randomUUID()}`,
    paid_on: dateFromToday(0),
    ...changes,
  });
  async function book(customer, changes) {
    const { data, error } = await admin.client.rpc('create_booking', bookingFor(customer, changes));
    assert.equal(error, null);
    return data;
  }
  const upgrade = (client, eventId, packageId = premium.id, amount = 3000) =>
    client.rpc('upgrade_event', {
      target_event_id: eventId,
      target_package_id: packageId,
      paid_amount_sen: amount,
      paid_reference: 'UPGRADE-1',
      paid_on: dateFromToday(0),
    });
  async function readEvent(eventId) {
    const { data, error } = await admin.client
      .from('mst_event')
      .select('*, cfg_event_storage(allocation_gb), trn_event_purchase(*)')
      .eq('id', eventId)
      .order('created_at', { referencedTable: 'trn_event_purchase' })
      .single();
    assert.equal(error, null);
    return data;
  }
  const historyOf = (eventId) =>
    queryLocalDatabase(
      `select action, actor_user_id, reason, details from public.aud_activity_log
       where event_id = '${eventId}' order by id`,
    );

  await t.test('only an Admin can book, upgrade, extend or move an event', async () => {
    const eventId = await book(couple);
    for (const client of [anonymous, couple.client, trusted]) {
      for (const attempt of [
        client.rpc('create_booking', bookingFor(couple)),
        upgrade(client, eventId),
        client.rpc('extend_event', {
          target_event_id: eventId,
          change_reason: 'More',
          new_storage_gb: 99,
        }),
        client.rpc('update_event_date', {
          target_event_id: eventId,
          new_event_date: dateFromToday(60),
          change_reason: 'Later',
        }),
        client.rpc('decline_booking_request', { target_request_id: randomUUID() }),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }
    const event = await readEvent(eventId);
    assert.equal(event.trn_event_purchase.length, 1);
    assert.equal(event.cfg_event_storage.allocation_gb, 10);
  });

  await t.test('a request becomes one event for the same customer', async () => {
    const request = {
      customer_id: couple.id,
      event_name: 'Nikah',
      event_date: dateFromToday(40),
      venue_name: 'Masjid',
      expected_attendance: 100,
    };
    const sendRequest = () =>
      couple.client.from('trn_booking_request').insert(request).select('id, status').single();

    const { data: sent, error } = await sendRequest();
    assert.equal(error, null);
    assert.equal(sent.status, 'submitted');

    const forOther = await admin.client.rpc(
      'create_booking',
      bookingFor(otherCouple, { target_request_id: sent.id }),
    );
    assert.equal(forOther.error?.details, 'REQUEST_NOT_OPEN');

    const attempts = await Promise.all(
      [1, 2, 3].map(() =>
        admin.client.rpc('create_booking', bookingFor(couple, { target_request_id: sent.id })),
      ),
    );
    assert.equal(attempts.filter(({ error }) => error === null).length, 1);

    const { data: declined } = await sendRequest();
    const decline = { target_request_id: declined.id };
    assert.equal((await admin.client.rpc('decline_booking_request', decline)).error, null);
    const again = await admin.client.rpc('decline_booking_request', decline);
    assert.equal(again.error?.details, 'REQUEST_NOT_OPEN');

    const { data: withdrawn } = await sendRequest();
    const withdraw = { target_request_id: withdrawn.id };
    const byOther = await otherCouple.client.rpc('withdraw_booking_request', withdraw);
    assert.equal(byOther.error?.details, 'REQUEST_NOT_OPEN');
    assert.equal((await couple.client.rpc('withdraw_booking_request', withdraw)).error, null);

    const spoofed = await couple.client
      .from('trn_booking_request')
      .insert({ ...request, customer_id: otherCouple.id });
    assert.equal(spoofed.error?.code, '42501');
    const preApproved = await couple.client
      .from('trn_booking_request')
      .insert({ ...request, status: 'booked' });
    assert.equal(preApproved.error?.code, '42501');
  });

  await t.test('a booking sent several times creates one event', async () => {
    const booking = bookingFor(couple, { new_event_name: 'Double submit' });
    const results = await Promise.all(
      Array.from({ length: 8 }, () => admin.client.rpc('create_booking', booking)),
    );
    assert.equal(results.filter(({ error }) => error === null).length, 1);
    assert.ok(
      results.every(({ error }) => error === null || error.details === 'DUPLICATE_BOOKING'),
    );
  });

  await t.test('bookings need a couple and a package that is for sale', async () => {
    const inactive = await createPackage('Inactive', { status: 'inactive' });
    for (const [changes, code] of [
      [{ target_customer_id: admin.id }, 'CUSTOMER_NOT_FOUND'],
      [{ target_package_id: inactive.id }, 'PACKAGE_UNAVAILABLE'],
    ]) {
      const result = await admin.client.rpc('create_booking', bookingFor(couple, changes));
      assert.equal(result.error?.details, code);
    }
    const unpaid = bookingFor(couple, { paid_reference: ' ' });
    assert.equal((await admin.client.rpc('create_booking', unpaid)).error?.code, '23514');
  });

  await t.test('editing a package does not change a sold event', async () => {
    const changing = await createPackage('Changing');
    const eventId = await book(couple, { target_package_id: changing.id });
    const before = await readEvent(eventId);
    const edit = await admin.client
      .from('cfg_package')
      .update({
        upload_days: 0,
        retention_days: 1,
        features: ['invitation'],
        themes: ['rose'],
        photo_filters: ['original'],
        storage_allocation_gb: 1,
        status: 'inactive',
      })
      .eq('id', changing.id);
    assert.equal(edit.error, null);
    assert.deepEqual(await readEvent(eventId), before);
  });

  await t.test('couples see only their own events, and never storage or purchases', async () => {
    const eventId = await book(couple);
    const own = await couple.client.from('mst_event').select('customer_id');
    assert.ok(own.data.length > 0 && own.data.every((event) => event.customer_id === couple.id));
    assert.deepEqual(
      (await otherCouple.client.from('mst_event').select('id').eq('id', eventId)).data,
      [],
    );
    for (const table of ['cfg_event_storage', 'trn_event_purchase']) {
      assert.deepEqual((await couple.client.from(table).select('*')).data, []);
    }
    for (const table of [
      'mst_event',
      'trn_booking_request',
      'cfg_event_storage',
      'trn_event_purchase',
    ]) {
      assert.equal((await anonymous.from(table).select('*')).error?.code, '42501');
      assert.equal((await trusted.from(table).select('*')).error?.code, '42501');
    }
  });

  await t.test('nobody can edit entitlements, purchases or history through the API', async () => {
    const eventId = await book(couple);
    for (const { client } of [couple, admin]) {
      for (const changes of [
        { retention_days: 999 },
        { upload_days: 999 },
        { features: ['video'] },
        { event_date: dateFromToday(300) },
        { package_id: premium.id },
        { published_at: new Date().toISOString() },
        { customer_id: otherCouple.id },
      ]) {
        const update = await client.from('mst_event').update(changes).eq('id', eventId);
        assert.equal(update.error?.code, '42501', JSON.stringify(changes));
      }
      for (const attempt of [
        client.from('cfg_event_storage').update({ allocation_gb: 999 }).eq('event_id', eventId),
        client.from('trn_event_purchase').update({ amount_sen: 0 }).eq('event_id', eventId),
        client.from('trn_event_purchase').delete().eq('event_id', eventId),
        client.from('mst_event').delete().eq('id', eventId),
        client.from('aud_activity_log').select('id'),
        client.from('aud_activity_log').delete().gt('id', 0),
      ]) {
        assert.equal((await attempt).error?.code, '42501');
      }
    }
    const theme = await couple.client.from('mst_event').update({ theme: 'rose' }).eq('id', eventId);
    assert.equal(theme.error?.code, '23514', 'A theme outside the package is rejected');
  });

  await t.test('a couple publishes a complete event once', async () => {
    const eventId = await book(couple);
    const publish = (client) => client.rpc('publish_event', { target_event_id: eventId });
    assert.equal((await publish(otherCouple.client)).error?.details, 'EVENT_NOT_FOUND');
    assert.equal((await publish(couple.client)).error?.details, 'EVENT_NOT_READY');

    const edit = await couple.client.from('mst_event').update(INVITATION).eq('id', eventId);
    assert.equal(edit.error, null);
    const results = await Promise.all([1, 2, 3, 4].map(() => publish(couple.client)));
    assert.ok(results.every(({ error }) => error === null));
    assert.equal(new Set(results.map(({ data }) => data)).size, 1);
    assert.match(results[0].data, /^sofea-irfan-[0-9a-f]{10}$/);

    const cleared = await couple.client
      .from('mst_event')
      .update({ bride_name: '' })
      .eq('id', eventId);
    assert.equal(cleared.error?.code, '23514', 'A published invitation stays complete');
    const published = (await historyOf(eventId)).filter((row) => row.action === 'event_published');
    assert.equal(published.length, 1);
  });

  await t.test('a paid upgrade of a published event only adds entitlements', async () => {
    const eventId = await book(couple);
    await couple.client.from('mst_event').update(INVITATION).eq('id', eventId);
    const published = await couple.client.rpc('publish_event', { target_event_id: eventId });
    assert.equal(published.error, null);
    const before = await readEvent(eventId);

    assert.equal((await upgrade(admin.client, eventId, premium.id, 0)).error?.code, '23514');
    assert.equal((await readEvent(eventId)).retention_days, 14, 'An unpaid upgrade is undone');

    const results = await Promise.all(
      Array.from({ length: 6 }, () => upgrade(admin.client, eventId)),
    );
    assert.equal(results.filter(({ error }) => error === null).length, 1);
    assert.ok(
      results.every(({ error }) => error === null || error.details === 'NOTHING_TO_UPGRADE'),
    );

    const after = await readEvent(eventId);
    assert.equal(after.package_name, premium.name);
    assert.equal(after.status, 'published');
    assert.equal(after.slug, before.slug);
    assert.equal(after.upload_days, 3, 'The longer upload period is kept');
    assert.equal(after.uploads_end_on, before.uploads_end_on);
    assert.equal(after.retention_days, 90);
    assert.equal(after.retention_ends_on, dateFromToday(120));
    assert.equal(after.cfg_event_storage.allocation_gb, 60);
    assert.deepEqual(after.features, ['invitation', 'camera', 'video']);
    assert.deepEqual(after.themes, ['rose', 'ivory']);
    assert.deepEqual(after.photo_filters, ['original', 'heritage', 'cinema']);

    const [original, paidUpgrade] = after.trn_event_purchase;
    assert.equal(after.trn_event_purchase.length, 2);
    assert.deepEqual(original, before.trn_event_purchase[0], 'The first purchase is unchanged');
    assert.equal(original.entitlements.retention_days, 14);
    assert.equal(paidUpgrade.kind, 'upgrade');
    assert.equal(paidUpgrade.amount_sen, 3000);
    assert.equal(paidUpgrade.verified_by_user_id, admin.id);
    assert.equal(paidUpgrade.entitlements.storage_gb, 60);

    const downgrade = await upgrade(admin.client, eventId, basic.id);
    assert.equal(downgrade.error?.details, 'NOTHING_TO_UPGRADE');
    assert.deepEqual(await readEvent(eventId), after);

    const record = (await historyOf(eventId)).find((row) => row.action === 'event_upgraded');
    assert.equal(record.actor_user_id, admin.id);
    const details =
      typeof record.details === 'string' ? JSON.parse(record.details) : record.details;
    assert.equal(details.amount_sen, 3000);
    assert.equal(details.before.storage_gb, 10);
    assert.equal(details.after.storage_gb, 60);
  });

  await t.test('an extension needs a reason and cannot reduce anything', async () => {
    const eventId = await book(couple);
    const extend = (changes) =>
      admin.client.rpc('extend_event', {
        target_event_id: eventId,
        change_reason: 'Album nearly full',
        ...changes,
      });
    assert.equal((await extend({ new_storage_gb: 20, change_reason: ' ' })).error?.code, '23514');
    assert.equal((await extend({ new_storage_gb: 5 })).error?.details, 'CANNOT_REDUCE');
    assert.equal((await extend({ new_retention_days: 13 })).error?.details, 'CANNOT_REDUCE');
    assert.equal((await extend({})).error?.details, 'NOTHING_TO_CHANGE');
    assert.equal((await extend({ new_upload_days: 14 })).error?.code, '23514');
    assert.equal((await extend({ new_storage_gb: 20, new_retention_days: 30 })).error, null);

    const event = await readEvent(eventId);
    assert.equal(event.cfg_event_storage.allocation_gb, 20);
    assert.equal(event.retention_days, 30);
    assert.equal(event.upload_days, 3);
    assert.equal(event.trn_event_purchase.length, 1, 'An extension is not a purchase');
    const last = (await historyOf(eventId)).at(-1);
    assert.equal(last.action, 'event_extended');
    assert.equal(last.reason, 'Album nearly full');
  });

  await t.test('moving an event moves both end dates and is recorded', async () => {
    const eventId = await book(couple);
    const move = (new_event_date, change_reason = 'Postponed') =>
      admin.client.rpc('update_event_date', {
        target_event_id: eventId,
        new_event_date,
        change_reason,
      });
    assert.equal((await move(dateFromToday(-1))).error?.code, '22023');
    assert.equal((await move(dateFromToday(60), null)).error?.code, '23514');
    assert.equal((await move(dateFromToday(60))).error, null);
    const event = await readEvent(eventId);
    assert.equal(event.uploads_end_on, dateFromToday(63));
    assert.equal(event.retention_ends_on, dateFromToday(74));
    assert.equal((await historyOf(eventId)).at(-1).reason, 'Postponed');
  });

  await t.test('records of a sold event cannot be lost by deleting an account', async () => {
    for (const id of [couple.id, admin.id]) {
      assert.notEqual((await trusted.auth.admin.deleteUser(id)).error, null);
    }
    const { data } = await admin.client.from('mst_profile').select('user_id');
    assert.equal(data.length, 1);
  });
});
