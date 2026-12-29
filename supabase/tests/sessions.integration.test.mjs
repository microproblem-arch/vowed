import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import {
  changeLocalDatabase,
  clientOptions,
  localUrl,
  newPassword,
  queryLocalDatabase,
  readLocalKeys,
} from './local-supabase.mjs';

const id = randomUUID();
const booking = {
  new_event_name: 'Sanding',
  new_event_date: dateFromToday(30),
  new_venue_name: 'Dewan Seri',
  attendance: 300,
  new_contact_phone: '60123456789',
};
const payment = { paid_amount_sen: 100, paid_reference: 'REF', paid_on: dateFromToday(0) };

/** Every function that only an Admin may use, with arguments that reach its access check. */
const ADMIN_FUNCTIONS = {
  approve_booking_request: { target_request_id: id, reviewed_version: 'x' },
  cancel_booking_request: {},
  cancel_event: {},
  confirm_booking_payment: { target_request_id: id, reviewed_version: 'x', ...payment },
  correct_booking_addons: { target_request_id: id, chosen_addons: [] },
  correct_booking_request: { target_request_id: id, ...booking },
  correct_event_details: {},
  correct_payment: {},
  correct_request_package: { target_request_id: id, new_package_id: id },
  create_booking_request: {
    target_customer_id: id,
    target_package_id: id,
    ...booking,
    chosen_addons: [],
    reviewed_total_sen: 0,
  },
  decline_booking_request: {},
  delete_customer: { customer_id: id },
  extend_event: {},
  get_booking_request: { target_request_id: id },
  get_customer: { customer_id: id },
  get_event: { target_event_id: id },
  list_booking_history: { target_request_id: id },
  list_booking_requests: {},
  list_customers: {},
  list_event_history: { target_event_id: id },
  list_events: {},
  require_customer_admin: {},
  set_customer_active: {},
  start_invitation_resend: { customer_id: id },
  update_customer: { customer_id: id, new_full_name: 'x' },
  update_event_date: {},
  upgrade_event: {},
};

/** Functions of couples, guests and visitors, and the checks themselves. */
const OTHER_FUNCTIONS = [
  'business_today',
  'complete_registration',
  'get_guest_session',
  'get_invitation',
  'get_whatsapp_number',
  'is_account_active',
  'is_admin',
  'is_publishing_enabled',
  'join_event',
  'list_guest_albums',
  'list_own_bookings',
  'list_public_addons',
  'list_public_packages',
  'publish_event',
  'send_wish',
  'submit_booking_request',
  'withdraw_booking_request',
];

/** Tables that an Admin reads directly, with a readable column. The fixtures add a row to each. */
const ADMIN_TABLES = {
  cfg_package: 'id',
  cfg_addon: 'id',
  cfg_addon_group: 'id',
  cfg_business_setting: 'publishing_enabled',
  cfg_event_storage: 'event_id',
  trn_event_purchase: 'id',
  revenue_purchase: 'id',
  mst_event: 'id',
  trn_booking_request: 'id',
};

test('sessions decide what an account can reach', async (t) => {
  const { publishableKey } = await readLocalKeys();
  const {
    admin,
    couple,
    anonymous,
    trusted,
    basic,
    createPackage,
    createAddon,
    createAddonGroup,
    bookAndPublish,
    record,
    signInAs,
  } = await createEventFixtures(t, 'sessions');

  const newClient = () => createClient(localUrl, publishableKey, clientOptions);
  /** Sends only this access token, as an attacker would. The library cannot notice that it ended. */
  const withToken = (token) =>
    createClient(localUrl, publishableKey, {
      ...clientOptions,
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
  const tokenOf = async (client) => (await client.auth.getSession()).data.session.access_token;

  async function logIn({ email, password }) {
    const client = newClient();
    assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
    return client;
  }
  /** Signs in with a real code from Auth. The code is read from Auth instead of an inbox. */
  async function logInWithCode({ email }, type) {
    const { data, error } = await trusted.auth.admin.generateLink({ type, email });
    assert.equal(error, null);
    const client = newClient();
    const verified = await client.auth.verifyOtp({
      email,
      token: data.properties.email_otp,
      type: type === 'recovery' ? 'recovery' : 'email',
    });
    assert.equal(verified.error, null);
    return client;
  }
  const callAdminFunction = async (name, token) => {
    // The empty body is refused with 400, but only after the access checks.
    const response = await fetch(`${localUrl}/functions/v1/${name}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: '{}',
    });
    return response.status;
  };

  const onSale = await createPackage('On sale', { status: 'active' });
  const event = await bookAndPublish(couple);
  await createAddon('Card', { group_id: (await createAddonGroup('Booth')).id });

  /** Uploads one photo as a guest and returns the path of its file. */
  async function sharePhoto(guest_token) {
    const callMedia = async (body) => {
      const response = await fetch(`${localUrl}/functions/v1/guest-media`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ guest_token, ...body }),
      });
      assert.equal(response.status, 200);
      return response.json();
    };
    const media_id = randomUUID();
    const jpeg = Buffer.from([0xff, 0xd8, 0xff, 0x01]);
    const { original, thumbnail } = await callMedia({
      action: 'reserve',
      media_id,
      source: 'camera',
      photo_filter: 'original',
      mime_type: 'image/jpeg',
      size_bytes: jpeg.length,
      thumbnail_size_bytes: jpeg.length,
    });
    for (const { path, token } of [original, thumbnail]) {
      const upload = await anonymous.storage
        .from('event-photo')
        .uploadToSignedUrl(path, token, jpeg, { contentType: 'image/jpeg' });
      assert.equal(upload.error, null);
    }
    await callMedia({ action: 'confirm', media_id });
    return original.path;
  }

  async function expectAdminAccess(token) {
    const client = withToken(token);
    for (const [table, column] of Object.entries(ADMIN_TABLES)) {
      const { data, error } = await client.from(table).select(column).limit(1);
      assert.equal(error, null, table);
      assert.equal(data.length, 1, table);
    }
    assert.equal((await client.rpc('list_customers')).error, null);
    for (const name of ['create-customer', 'resend-invitation']) {
      assert.equal(await callAdminFunction(name, token), 400, name);
    }
  }

  async function expectNoAdminAccess(token) {
    const client = withToken(token);
    const answers = await Promise.all(
      Object.entries(ADMIN_FUNCTIONS).map(async ([name, parameters]) => {
        const { error } = await client.rpc(name, { ...exampleArguments[name], ...parameters });
        return [name, error?.code];
      }),
    );
    assert.deepEqual(
      answers.filter(([, code]) => code !== '42501'),
      [],
      'These functions did not refuse the token',
    );
    for (const [table, column] of Object.entries(ADMIN_TABLES)) {
      assert.deepEqual((await client.from(table).select(column).limit(1)).data, [], table);
    }
    const copy = { name: `Copy ${basic.name}`, price_sen: 1, upload_days: 3, retention_days: 14 };
    assert.equal((await client.from('cfg_package').insert(copy)).error?.code, '42501');
    const note = await client
      .from('cfg_event_storage')
      .update({ internal_note: 'x' })
      .eq('event_id', event.id)
      .select('event_id');
    assert.deepEqual(note.data, []);
    for (const name of ['create-customer', 'resend-invitation']) {
      assert.ok([401, 403].includes(await callAdminFunction(name, token)), name);
    }
  }

  // Null for each argument without a value above, so that PostgREST finds the function.
  const exampleArguments = Object.fromEntries(
    (
      await queryLocalDatabase(
        `select proname as name, array_to_string(proargnames[1:pronargs], ',') as arguments
         from pg_proc where pronamespace = 'public'::regnamespace
           and has_function_privilege('authenticated', oid, 'execute')`,
      )
    ).map(({ name, arguments: names }) => [
      name,
      Object.fromEntries(
        (names || '')
          .split(',')
          .filter(Boolean)
          .map((key) => [key, null]),
      ),
    ]),
  );

  await t.test('every function that signed-in users can call is classified', () => {
    assert.deepEqual(
      Object.keys(exampleArguments).sort(),
      [...Object.keys(ADMIN_FUNCTIONS), ...OTHER_FUNCTIONS].sort(),
      'Add new functions to one of the lists above, after deciding who may call them',
    );
  });

  await t.test('an Admin with a password keeps access when the session is refreshed', async () => {
    const { client } = await signInAs('ADMIN', 'refresh');
    await expectAdminAccess(await tokenOf(client));
    for (let round = 0; round < 2; round += 1) {
      const before = await tokenOf(client);
      assert.equal((await client.auth.refreshSession()).error, null);
      const after = await tokenOf(client);
      assert.notEqual(after, before);
      await expectAdminAccess(after);
    }
  });

  await t.test('a couple and a visitor reach no Admin operation', async () => {
    await expectNoAdminAccess(await tokenOf((await signInAs('COUPLE', 'plain')).client));
    for (const name of Object.keys(ADMIN_FUNCTIONS)) {
      const { error } = await anonymous.rpc(name, {
        ...exampleArguments[name],
        ...ADMIN_FUNCTIONS[name],
      });
      assert.equal(error?.code, '42501', name);
    }
  });

  await t.test('an Admin who logged out has no access with the old token', async () => {
    const { client, credentials } = await signInAs('ADMIN', 'logout');
    const other = await logIn(credentials);
    const token = await tokenOf(client);
    // The app logs out this device only.
    assert.equal((await client.auth.signOut({ scope: 'local' })).error, null);
    await expectNoAdminAccess(token);

    const otherToken = await tokenOf(other);
    await expectAdminAccess(otherToken);
    assert.equal((await other.auth.signOut({ scope: 'global' })).error, null);
    await expectNoAdminAccess(otherToken);
  });

  await t.test('a banned Admin has no access with the old token', async () => {
    const { client, id: adminId } = await signInAs('ADMIN', 'banned');
    const token = await tokenOf(client);
    const ban = await trusted.auth.admin.updateUserById(adminId, { ban_duration: '1h' });
    assert.equal(ban.error, null);
    await expectNoAdminAccess(token);
  });

  await t.test('a session past its own end has no access', async () => {
    const { client, id: adminId } = await signInAs('ADMIN', 'expired');
    const token = await tokenOf(client);
    // The end that Auth can store on a session. The app does not set one.
    await changeLocalDatabase([
      `update auth.sessions set not_after = now() - interval '1 second' where user_id = '${adminId}'`,
    ]);
    await expectNoAdminAccess(token);
  });

  await t.test('a new Admin password ends access on other devices', async () => {
    const { client, credentials } = await signInAs('ADMIN', 'changed');
    const other = await tokenOf(await logIn(credentials));
    assert.equal((await client.auth.updateUser({ password: newPassword() })).error, null);
    await expectNoAdminAccess(other);
    await expectAdminAccess(await tokenOf(client));
  });

  for (const type of ['magiclink', 'recovery']) {
    await t.test(`an Admin session from a ${type} code cannot do Admin work`, async () => {
      const { credentials } = await signInAs('ADMIN', type);
      const client = await logInWithCode(credentials, type);
      await expectNoAdminAccess(await tokenOf(client));

      // Saving a password does not upgrade the session. Logging in with it does.
      const password = newPassword();
      assert.equal((await client.auth.updateUser({ password })).error, null);
      assert.equal((await client.auth.refreshSession()).error, null);
      await expectNoAdminAccess(await tokenOf(client));
      await expectAdminAccess(await tokenOf(await logIn({ ...credentials, password })));
    });
  }

  await t.test('an ended couple session loses bookings, events and photos at once', async () => {
    const customer = await signInAs('COUPLE', 'ended');
    const withWishes = await createPackage('Wishes', {
      features: ['invitation', 'camera', 'wishes'],
    });
    const own = await bookAndPublish(customer, { target_package_id: withWishes.id });
    const draft = await record(customer, {});
    const guest_token = randomBytes(32).toString('hex');
    const joined = await anonymous.rpc('join_event', {
      event_slug: own.slug,
      guest_name: 'Aina',
      guest_token,
    });
    assert.equal(joined.error, null);
    const path = await sharePhoto(guest_token);

    const other = await logIn(customer.credentials);
    const token = await tokenOf(other);
    const old = withToken(token);
    const photos = old.storage.from('event-photo');
    const rowsOf = (table) => old.from(table).select('id').limit(5);
    const sent = await anonymous.rpc('send_wish', {
      guest_token,
      wish_id: randomUUID(),
      wish_message: 'Selamat pengantin baru',
    });
    assert.equal(sent.error, null);
    // Payments of the former test bank are history that couples can still read.
    await changeLocalDatabase([
      `insert into public.trn_payment
         (booking_request_id, customer_id, provider, is_simulated, amount_sen, status)
       values ('${draft}', '${customer.id}', (select min(name) from public.cfg_payment_provider),
         true, 100, 'failed')`,
    ]);
    const readable = [
      'mst_event',
      'trn_booking_request',
      'mst_guest',
      'trn_wish',
      'trn_media',
      'trn_payment',
    ];
    const readAlbums = () =>
      old.rpc('list_guest_albums', { target_event_id: own.id, page_limit: 10, page_offset: 0 });

    for (const table of readable) {
      assert.ok((await rowsOf(table)).data.length > 0, table);
    }
    assert.equal((await old.from('mst_profile').select('role')).data.length, 1);
    assert.equal((await old.rpc('list_own_bookings')).data.length, 2);
    assert.equal((await photos.download(path)).error, null);
    assert.equal((await readAlbums()).data.length, 1);
    const earlierLink = (await photos.createSignedUrl(path, 60)).data.signedUrl;

    const changed = await customer.client.auth.updateUser({ password: newPassword() });
    assert.equal(changed.error, null);

    for (const table of readable) {
      assert.deepEqual((await rowsOf(table)).data, [], table);
    }
    assert.deepEqual((await old.from('mst_profile').select('role')).data, []);
    assert.deepEqual((await old.rpc('list_own_bookings')).data, []);
    const albums = await readAlbums();
    assert.deepEqual([albums.error, albums.data], [null, []]);
    assert.notEqual((await photos.download(path)).error, null);
    assert.notEqual((await photos.createSignedUrl(path, 60)).error, null);

    const edit = old.from('mst_event').update({ heading: 'x' }).eq('id', own.id).select('id');
    assert.deepEqual((await edit).data, []);
    const publish = await old.rpc('publish_event', { target_event_id: own.id });
    assert.equal(publish.error?.details, 'EVENT_NOT_FOUND');
    const withdraw = await old.rpc('withdraw_booking_request', { target_request_id: draft });
    assert.equal(withdraw.error?.details, 'REQUEST_NOT_OPEN');
    const submission = {
      target_package_id: onSale.id,
      ...booking,
      new_event_name: 'Bertandang',
      chosen_addons: [],
      reviewed_total_sen: onSale.price_sen,
    };
    assert.equal((await old.rpc('submit_booking_request', submission)).error?.code, '42501');

    // A link that was already made works until it expires. Storage does not ask for a session again.
    assert.equal((await fetch(earlierLink)).status, 200);

    // The device that changed the password, and guests, continue.
    assert.equal((await customer.client.rpc('list_own_bookings')).data.length, 2);
    const accepted = await customer.client.rpc('submit_booking_request', submission);
    assert.equal(accepted.error, null);
    assert.equal((await anonymous.rpc('get_guest_session', { guest_token })).error, null);
  });

  await t.test('a couple session from an email code can use the portal', async () => {
    const client = await logInWithCode(couple.credentials, 'magiclink');
    const token = await tokenOf(client);
    assert.ok((await withToken(token).rpc('list_own_bookings')).data.length > 0);
    const { error } = await withToken(token).rpc('list_customers');
    assert.equal(error?.code, '42501');
  });

  await t.test('the API does not expose the sessions of Auth', async () => {
    for (const client of [anonymous, couple.client, admin.client, trusted]) {
      for (const table of ['sessions', 'users', 'mfa_amr_claims']) {
        const { data, error } = await client.schema('auth').from(table).select('id').limit(1);
        assert.equal(data, null);
        assert.equal(error?.code, 'PGRST106');
      }
    }
    const [grants] = await queryLocalDatabase(
      `select has_table_privilege('authenticated', 'auth.sessions', 'select')
         or has_table_privilege('anon', 'auth.sessions', 'select') as readable,
         has_function_privilege('anon', 'public.is_account_active()', 'execute') as visitor`,
    );
    assert.deepEqual(grants, { readable: false, visitor: false });
    assert.equal((await couple.client.rpc('is_account_active')).data, true);
  });
});
