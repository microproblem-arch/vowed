import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { createClient } from '@supabase/supabase-js';
import {
  changeLocalDatabase,
  clientOptions,
  localUrl,
  newPassword,
  queryLocalDatabase,
  readLocalKeys,
} from './local-supabase.mjs';

export const INVITATION = {
  bride_name: 'Sofea',
  groom_name: 'Irfan',
  start_time: '11:00',
  venue_name: 'Dewan Seri',
  theme: 'ivory',
  welcome_message: 'Jemput datang',
};

/** Every package includes these. */
export const STANDARD_FEATURES = ['qr', 'download'];

/** A calendar date in Malaysian time, like the database uses for deadlines. */
export const dateFromToday = (days) => {
  const date = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  return date.toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
};

/** Signs in an Admin and two couples, and adds helpers for events. Everything is removed after the test. */
export async function createEventFixtures(t, suite) {
  const { publishableKey, secretKey } = await readLocalKeys();
  const trusted = createClient(localUrl, secretKey, clientOptions);
  const anonymous = createClient(localUrl, publishableKey, clientOptions);
  const runId = randomUUID();
  const userIds = [];

  t.after(async () => {
    // Events, purchases and history cannot be deleted through the API, so fixtures are removed here.
    const events = `(select id from public.mst_event where package_name like '%${runId}')`;
    const packages = `(select id from public.cfg_package where name like '%${runId}')`;
    const addons = `(select id from public.cfg_addon where name like '%${runId}')`;
    const groups = `(select id from public.cfg_addon_group where name like '%${runId}')`;
    const users = userIds.map((id) => `'${id}'`).join();
    const requests = `(select id from public.trn_booking_request where customer_id in (${users}))`;
    const files = await queryLocalDatabase(
      `select name from storage.objects where bucket_id = 'event-photo'
         and (storage.foldername(name))[1] in (select event.id::text from ${events} as event)`,
    );
    for (let start = 0; start < files.length; start += 1000) {
      const names = files.slice(start, start + 1000).map(({ name }) => name);
      assert.equal((await trusted.storage.from('event-photo').remove(names)).error, null);
    }
    await changeLocalDatabase([
      `delete from public.trn_media where event_id in ${events}`,
      `delete from public.aud_activity_log where event_id in ${events} or package_id in ${packages}
         or customer_id in (${users}) or booking_request_id in ${requests} or addon_id in ${addons}
         or details -> 'after' ->> 'id' in (select id::text from ${groups} as service)`,
      `delete from public.trn_event_purchase where event_id in ${events}`,
      `delete from public.trn_payment where customer_id in (${users})`,
      `delete from public.cfg_event_storage where event_id in ${events}`,
      `delete from public.mst_event where id in ${events}`,
      `delete from public.trn_booking_addon where booking_request_id in ${requests}`,
      `delete from public.cfg_addon where id in ${addons}`,
      `delete from public.cfg_addon_group where id in ${groups}`,
      `delete from public.trn_booking_request where package_id in ${packages} or customer_id in (${users})`,
      `delete from public.cfg_package where id in ${packages}`,
    ]);
    const deletions = await Promise.all(userIds.map((id) => trusted.auth.admin.deleteUser(id)));
    assert.ok(deletions.every(({ error }) => !error || error.code === 'user_not_found'));
  });

  async function signInAs(role, label) {
    const email = `${suite}-${label}-${runId}@example.test`;
    const password = newPassword();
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
    return { client, id: data.user.id, credentials: { email, password } };
  }

  const admin = await signInAs('ADMIN', 'admin');
  const couple = await signInAs('COUPLE', 'couple');
  const otherCouple = await signInAs('COUPLE', 'other');

  async function createPackage(label, { features = ['invitation', 'camera'], ...changes } = {}) {
    const { data, error } = await admin.client
      .from('cfg_package')
      .insert({
        name: `${label} ${runId}`,
        price_sen: 4900,
        upload_days: 3,
        retention_days: 14,
        features: [...features, ...STANDARD_FEATURES],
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

  async function createAddon(label, changes = {}) {
    const { data, error } = await admin.client
      .from('cfg_addon')
      .insert({ name: `${label} ${runId}`, unit_price_sen: 200, status: 'active', ...changes })
      .select()
      .single();
    assert.equal(error, null);
    return data;
  }

  /** A service whose add-ons are options to choose from. */
  async function createAddonGroup(label, changes = {}) {
    const { data, error } = await admin.client
      .from('cfg_addon_group')
      .insert({ name: `${label} ${runId}`, ...changes })
      .select()
      .single();
    assert.equal(error, null);
    return data;
  }

  /** What an Admin sends to record a booking, which is then approved at once. */
  const bookingFor = (customer, changes = {}) => ({
    target_customer_id: customer.id,
    target_package_id: basic.id,
    new_event_name: 'Sanding',
    new_event_date: dateFromToday(30),
    new_venue_name: 'Dewan Seri',
    attendance: 300,
    new_contact_phone: '60123456789',
    chosen_addons: [],
    reviewed_total_sen: basic.price_sen,
    ...changes,
  });
  /** The full payment of a booking as it is now. */
  async function paymentFor(requestId, changes = {}) {
    const { data } = await admin.client.rpc('get_booking_request', {
      target_request_id: requestId,
    });
    return {
      target_request_id: requestId,
      reviewed_version: data?.[0].version ?? null,
      paid_amount_sen: basic.price_sen,
      paid_reference: `REF-${randomUUID()}`,
      paid_on: dateFromToday(0),
      ...changes,
    };
  }
  async function record(customer, changes) {
    const booking = bookingFor(customer, changes);
    const { data, error } = await admin.client.rpc('create_booking_request', booking);
    assert.equal(error, null);
    return data;
  }
  /** Records a booking and confirms its payment. Returns the ID of the event. */
  async function book(customer, changes, payment) {
    const { data, error } = await admin.client.rpc(
      'confirm_booking_payment',
      await paymentFor(await record(customer, changes), payment),
    );
    assert.equal(error, null);
    return data;
  }

  /** Books an event, completes its invitation and publishes it. */
  async function bookAndPublish(customer, changes) {
    const id = await book(customer, changes);
    const edit = await customer.client.from('mst_event').update(INVITATION).eq('id', id);
    assert.equal(edit.error, null);
    const { data: slug, error } = await customer.client.rpc('publish_event', {
      target_event_id: id,
    });
    assert.equal(error, null);
    return { id, slug };
  }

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
  async function historyOf(eventId) {
    const rows = await queryLocalDatabase(
      `select action, actor_user_id, reason, details from public.aud_activity_log
       where event_id = '${eventId}' order by id`,
    );
    return rows.map((row) => ({
      ...row,
      details: typeof row.details === 'string' ? JSON.parse(row.details) : row.details,
    }));
  }

  return {
    admin,
    couple,
    otherCouple,
    anonymous,
    trusted,
    basic,
    createPackage,
    createAddon,
    createAddonGroup,
    bookingFor,
    paymentFor,
    record,
    book,
    bookAndPublish,
    readEvent,
    historyOf,
    signInAs,
  };
}
