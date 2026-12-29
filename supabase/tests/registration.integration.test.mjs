import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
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

test('a registered account gets one customer profile', async (t) => {
  const { publishableKey } = await readLocalKeys();
  const { admin, couple, anonymous, trusted, createPackage } = await createEventFixtures(
    t,
    'registration',
  );
  const runId = randomUUID();
  const userIds = [];
  t.after(async () => {
    const users = userIds.map((id) => `'${id}'`).join();
    await changeLocalDatabase([
      `delete from public.trn_booking_request where customer_id in (${users})`,
      `delete from public.aud_activity_log where customer_id in (${users})`,
    ]);
    const deletions = await Promise.all(userIds.map((id) => trusted.auth.admin.deleteUser(id)));
    assert.ok(deletions.every(({ error }) => !error || error.code === 'user_not_found'));
  });

  const newClient = () => createClient(localUrl, publishableKey, clientOptions);
  /** Sends only this access token. The library cannot notice that its session ended. */
  const withToken = (token) =>
    createClient(localUrl, publishableKey, {
      ...clientOptions,
      global: { headers: { Authorization: `Bearer ${token}` } },
    });
  const tokenOf = async (client) => (await client.auth.getSession()).data.session.access_token;
  const complete = (client, new_full_name = 'Aisyah Rahman') =>
    client.rpc('complete_registration', { new_full_name });

  /** A login with a verified email, but without a profile, as after an interrupted registration. */
  async function registerLogin(label, metadata = {}) {
    const email = `registration-${label}-${runId}@example.test`;
    const password = newPassword();
    const { data, error } = await trusted.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: metadata,
    });
    assert.equal(error, null);
    userIds.push(data.user.id);
    const client = newClient();
    assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
    return { id: data.user.id, email, password, client };
  }

  const profilesOf = (id) =>
    queryLocalDatabase(
      `select full_name, role, invitation_status, self_registered,
         activated_at is not null as activated, invitation_sent_at
       from public.mst_profile where user_id = '${id}'`,
    );
  const setEmailVerified = (id, verified) =>
    changeLocalDatabase([
      `update auth.users set email_confirmed_at = ${verified ? 'now()' : 'null'} where id = '${id}'`,
    ]);

  const onSale = await createPackage('On sale', { status: 'active' });
  const booking = {
    target_package_id: onSale.id,
    new_event_name: 'Sanding',
    new_event_date: dateFromToday(30),
    new_venue_name: 'Dewan Seri',
    attendance: 300,
    new_contact_phone: '60123456789',
    chosen_addons: [],
    reviewed_total_sen: onSale.price_sen,
  };

  await t.test('creates an activated customer with a trimmed name, who can book', async () => {
    const person = await registerLogin('new');
    const early = await person.client.rpc('submit_booking_request', booking);
    assert.equal(early.error?.details, 'CUSTOMER_NOT_FOUND');
    assert.deepEqual((await person.client.rpc('list_own_bookings')).data, []);

    const { data, error } = await complete(person.client, ' \t Aisyah Rahman \n');
    assert.deepEqual([data, error], [null, null]);
    assert.deepEqual(await profilesOf(person.id), [
      {
        full_name: 'Aisyah Rahman',
        role: 'COUPLE',
        invitation_status: 'ACTIVATED',
        self_registered: true,
        activated: true,
        invitation_sent_at: null,
      },
    ]);
    assert.equal((await person.client.rpc('submit_booking_request', booking)).error, null);

    const [seen] = (await admin.client.rpc('get_customer', { customer_id: person.id })).data;
    assert.equal(seen.self_registered, true);
    assert.equal(seen.can_resend_invitation, false);
    assert.equal(seen.can_delete, false);
  });

  await t.test('never gives a role that the browser asked for', async () => {
    const person = await registerLogin('metadata', { role: 'ADMIN', full_name: 'Attacker' });
    const extra = await person.client.rpc('complete_registration', {
      new_full_name: 'Aisyah',
      role: 'ADMIN',
    });
    assert.equal(extra.error?.code, 'PGRST202', 'Unknown parameters must be refused');
    assert.equal((await complete(person.client)).error, null);
    await person.client.auth.updateUser({ data: { role: 'ADMIN' } });
    assert.equal((await profilesOf(person.id))[0].role, 'COUPLE');
    assert.equal((await person.client.rpc('is_admin')).data, false);
    assert.equal((await person.client.rpc('list_customers')).error?.code, '42501');
  });

  await t.test('refuses an ended session, a deactivated login and visitors', async () => {
    const person = await registerLogin('ended');
    const token = await tokenOf(person.client);
    assert.equal((await person.client.auth.signOut({ scope: 'global' })).error, null);
    assert.equal((await complete(withToken(token))).error?.code, '42501');

    const banned = await registerLogin('banned');
    const ban = await trusted.auth.admin.updateUserById(banned.id, { ban_duration: '1h' });
    assert.equal(ban.error, null);
    assert.equal((await complete(banned.client)).error?.code, '42501');

    for (const client of [anonymous, trusted]) {
      assert.equal((await complete(client)).error?.code, '42501');
    }
    assert.deepEqual(await profilesOf(person.id), []);
    assert.deepEqual(await profilesOf(banned.id), []);
  });

  await t.test('refuses an email that is not verified', async () => {
    const person = await registerLogin('unverified');
    await setEmailVerified(person.id, false);
    const { error, status } = await complete(person.client);
    assert.deepEqual([status, error?.details], [409, 'EMAIL_NOT_VERIFIED']);
    assert.deepEqual(await profilesOf(person.id), []);

    await setEmailVerified(person.id, true);
    assert.equal((await complete(person.client)).error, null);
    // Sending an invitation again makes an email unverified while an old session may still exist.
    await setEmailVerified(person.id, false);
    const refused = await person.client.rpc('submit_booking_request', booking);
    assert.deepEqual([refused.status, refused.error?.details], [409, 'EMAIL_NOT_VERIFIED']);
    const [{ count }] = await queryLocalDatabase(
      `select count(*)::int from public.trn_booking_request where customer_id = '${person.id}'`,
    );
    assert.equal(count, 0);
  });

  await t.test('refuses a name that is empty or too long, and can then be repeated', async () => {
    const person = await registerLogin('name');
    for (const name of ['', ' \t\n ', null, 'x'.repeat(121)]) {
      assert.equal((await complete(person.client, name)).error?.code, '22023');
    }
    assert.deepEqual(await profilesOf(person.id), []);

    assert.equal((await complete(person.client, 'x'.repeat(120))).error, null);
    const [first] = await profilesOf(person.id);
    assert.equal((await complete(person.client, 'Another name')).error, null);
    assert.deepEqual(await profilesOf(person.id), [first]);
  });

  await t.test('an interrupted registration is finished after logging in again', async () => {
    const person = await registerLogin('interrupted');
    await person.client.auth.signOut();
    const later = newClient();
    const { email, password } = person;
    assert.equal((await later.auth.signInWithPassword({ email, password })).error, null);
    assert.deepEqual((await later.from('mst_profile').select('role')).data, []);
    assert.equal((await complete(later)).error, null);
    assert.deepEqual((await later.from('mst_profile').select('role')).data, [{ role: 'COUPLE' }]);
  });

  await t.test('simultaneous calls give one profile and no error', async () => {
    for (let round = 0; round < 3; round++) {
      const person = await registerLogin(`parallel-${round}`);
      const calls = Array.from({ length: 10 }, (_, call) =>
        complete(person.client, `Name ${call}`),
      );
      assert.deepEqual(
        (await Promise.all(calls)).map(({ error }) => error),
        Array(10).fill(null),
      );
      assert.equal((await profilesOf(person.id)).length, 1);
    }
  });

  await t.test('an Admin, a customer and an invited customer keep their profile', async () => {
    const invited = await registerLogin('invited');
    const inserted = await trusted.from('mst_profile').insert({
      user_id: invited.id,
      full_name: 'Invited name',
      role: 'COUPLE',
      invitation_status: 'SENT',
      invitation_sent_at: new Date().toISOString(),
    });
    assert.equal(inserted.error, null);

    for (const { id, client } of [admin, couple, invited]) {
      const before = await profilesOf(id);
      assert.equal(before[0].self_registered, false);
      assert.equal((await complete(client, 'Replaced')).error, null);
      assert.deepEqual(await profilesOf(id), before);
    }
    assert.equal((await admin.client.rpc('list_customers')).error, null);
  });

  await t.test('an Admin cannot invite the email of an unfinished registration', async () => {
    const person = await registerLogin('occupied');
    const response = await fetch(`${localUrl}/functions/v1/create-customer`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${await tokenOf(admin.client)}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ email: person.email, full_name: 'Chosen by an Admin' }),
    });
    const body = await response.json();
    assert.deepEqual([response.status, body.code], [409, 'EMAIL_EXISTS']);
    assert.match(body.message, /finish registering on the website/);
    assert.deepEqual(await profilesOf(person.id), []);
    assert.equal((await complete(person.client)).error, null);
  });

  await t.test('browsers cannot write profiles themselves', async () => {
    const person = await registerLogin('direct');
    const row = { user_id: person.id, full_name: 'Attacker', role: 'ADMIN' };
    assert.equal((await person.client.from('mst_profile').insert(row)).error?.code, '42501');
    assert.equal((await complete(person.client)).error, null);
    for (const changes of [{ role: 'ADMIN' }, { self_registered: false }]) {
      const update = person.client.from('mst_profile').update(changes).eq('user_id', person.id);
      assert.equal((await update).error?.code, '42501');
    }
  });

  await t.test('browsers have no right to the numbering of the history', async () => {
    const [rights] = await queryLocalDatabase(
      `select bool_or(has_sequence_privilege(role, 'public.aud_activity_log_id_seq', 'usage, select, update'))
         as allowed from unnest(array['anon', 'authenticated']) as role`,
    );
    assert.equal(rights.allowed, false);
  });
});
