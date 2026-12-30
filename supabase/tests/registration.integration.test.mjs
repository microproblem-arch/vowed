import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import {
  changeLocalDatabase,
  clientOptions,
  findEmail,
  localUrl,
  mailpitUrl,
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
    assert.match(body.message, /log in with a code on the website/);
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

test('Auth proves the email with a code', async (t) => {
  const { publishableKey, secretKey } = await readLocalKeys();
  const trusted = createClient(localUrl, secretKey, clientOptions);
  const newClient = () => createClient(localUrl, publishableKey, clientOptions);
  const runId = randomUUID();
  const emailFor = (label) => `codes-${label}-${runId}@example.test`;
  t.after(async () => {
    const mine = await queryLocalDatabase(
      `select id from auth.users where email like 'codes-%-${runId}@example.test'`,
    );
    const deletions = await Promise.all(mine.map(({ id }) => trusted.auth.admin.deleteUser(id)));
    assert.ok(deletions.every(({ error }) => !error));
    const search = encodeURIComponent(`to:${runId}`);
    await fetch(`${mailpitUrl}/api/v1/search?query=${search}`, { method: 'DELETE' });
  });

  const askToRegister = (email) => newClient().auth.signInWithOtp({ email });
  const askToRecover = (email) => newClient().auth.resetPasswordForEmail(email);
  const signUp = (email, password) => newClient().auth.signUp({ email, password });
  const passwordError = async (email, password) =>
    (await newClient().auth.signInWithPassword({ email, password })).error?.code;

  async function readEmail(address, seen) {
    const id = await findEmail(address, seen);
    const { Subject, HTML } = await (await fetch(`${mailpitUrl}/api/v1/message/${id}`)).json();
    return { id, subject: Subject, html: HTML, code: HTML.match(/>\s*(\d{8})\s*</)?.[1] };
  }
  async function existingUser(label) {
    const email = emailFor(label);
    const password = newPassword();
    const { data, error } = await trusted.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
    });
    assert.equal(error, null);
    return { id: data.user.id, email, password };
  }
  /** Auth allows one email a minute for each address. This makes the last one look older. */
  const passEmailLimit = (email) =>
    changeLocalDatabase([
      `update auth.users set confirmation_sent_at = confirmation_sent_at - interval '2 minutes',
         recovery_sent_at = recovery_sent_at - interval '2 minutes' where email = '${email}'`,
    ]);

  await t.test('every email shows a code, and no link that a scanner could use up', async () => {
    const newcomer = emailFor('new');
    const known = await existingUser('known');
    const forgetful = await existingUser('forgetful');
    assert.equal((await askToRegister(newcomer)).error, null);
    assert.equal((await askToRegister(known.email)).error, null);
    assert.equal((await askToRecover(forgetful.email)).error, null);

    for (const [address, type] of [
      [newcomer, 'email'],
      [known.email, 'email'],
      [forgetful.email, 'recovery'],
    ]) {
      const { subject, html, code } = await readEmail(address);
      assert.equal(subject, 'Your Vowed code');
      assert.match(code ?? 'none', /^\d{8}$/);
      assert.doesNotMatch(html, /<a\s|\/verify|token_hash|\{\{/);
      assert.ok(!html.includes(address), 'The email must not repeat the address');
      const { data, error } = await newClient().auth.verifyOtp({
        email: address,
        token: code,
        type,
      });
      assert.equal(error, null);
      assert.equal(data.user.email, address);
    }
    assert.equal(await passwordError(known.email, known.password), undefined);
  });

  await t.test('refuses wrong, replaced, used and expired codes with one answer', async () => {
    const email = emailFor('wrong');
    const check = async (token) =>
      (await newClient().auth.verifyOtp({ email, token, type: 'email' })).error?.code;
    assert.equal((await askToRegister(email)).error, null);
    const first = await readEmail(email);
    assert.equal(await check(first.code === '00000000' ? '11111111' : '00000000'), 'otp_expired');

    assert.equal((await askToRegister(email)).error?.code, 'over_email_send_rate_limit');
    await passEmailLimit(email);
    assert.equal((await askToRegister(email)).error, null);
    const second = await readEmail(email, [first.id]);
    assert.equal(await check(first.code), 'otp_expired');
    assert.equal(await check(second.code), undefined);
    assert.equal(await check(second.code), 'otp_expired');

    await passEmailLimit(email);
    assert.equal((await askToRegister(email)).error, null);
    const third = await readEmail(email, [first.id, second.id]);
    await changeLocalDatabase([
      `update auth.users set recovery_sent_at = now() - interval '61 minutes' where email = '${email}'`,
    ]);
    assert.equal(await check(third.code), 'otp_expired');
  });

  // The app logs in with a recovery code, because asking for one leaves the invitation link working. A login
  // code, which someone can still request directly, replaces the link. Both codes activate the account.
  for (const [kind, type, linkSurvivesRequest] of [
    ['registration', 'email', false],
    ['recovery', 'recovery', true],
  ]) {
    await t.test(`an invited customer can activate with a ${kind} code`, async () => {
      const email = emailFor(`invited-${kind}`);
      const { data: invited } = await trusted.auth.admin.generateLink({ type: 'invite', email });
      const customer = { user_id: invited.user.id, full_name: 'Invited', role: 'COUPLE' };
      assert.equal((await trusted.from('mst_profile').insert(customer)).error, null);
      await passEmailLimit(email);
      const ask = kind === 'registration' ? askToRegister : askToRecover;
      assert.equal((await ask(email)).error, null);

      const [{ link_works: linkWorks }] = await queryLocalDatabase(
        `select confirmation_token = '${invited.properties.hashed_token}' as link_works
         from auth.users where email = '${email}'`,
      );
      assert.equal(linkWorks, linkSurvivesRequest);

      const { code } = await readEmail(email);
      const client = newClient();
      assert.equal((await client.auth.verifyOtp({ email, token: code, type })).error, null);
      assert.equal((await client.auth.updateUser({ password: newPassword() })).error, null);
      // The registration page does this too. The customer keeps the profile that the Admin created.
      assert.equal(
        (await client.rpc('complete_registration', { new_full_name: 'Replaced' })).error,
        null,
      );
      const { data: profile } = await client
        .from('mst_profile')
        .select('full_name, invitation_status')
        .single();
      assert.deepEqual(profile, { full_name: 'Invited', invitation_status: 'ACTIVATED' });

      const link = { token_hash: invited.properties.hashed_token, type: 'invite' };
      assert.equal((await newClient().auth.verifyOtp(link)).error?.code, 'otp_expired');
    });
  }

  await t.test('the first answer does not show whether an email has an account', async () => {
    const known = await existingUser('listed');
    for (const ask of [askToRecover, askToRegister]) {
      await passEmailLimit(known.email);
      const answers = [await ask(known.email), await ask(emailFor(`unlisted-${ask.name}`))];
      assert.deepEqual(answers[0], answers[1]);
      assert.equal(answers[0].error, null);
    }
    assert.equal(await passwordError(known.email, newPassword()), 'invalid_credentials');
    assert.equal(await passwordError(emailFor('nobody'), newPassword()), 'invalid_credentials');
  });

  /** The owner registers with a code, as the page will do. Repeats a request that Auth refused. */
  async function ownerRegisters(email) {
    let sent = await askToRegister(email);
    for (let attempt = 0; sent.error && attempt < 3; attempt++) {
      await passEmailLimit(email);
      sent = await askToRegister(email);
    }
    assert.equal(sent.error, null);
    // More than one email can arrive. Only the newest code works.
    const seen = [];
    for (let attempt = 0; attempt < 3; attempt++) {
      const { id, code } = await readEmail(email, seen);
      seen.push(id);
      const client = newClient();
      const { error } = await client.auth.verifyOtp({ email, token: code, type: 'email' });
      if (!error) {
        return client;
      }
    }
    assert.fail('No code worked');
  }

  await t.test('a password planted before the owner registers never works', async () => {
    const email = emailFor('planted');
    const planted = newPassword();
    assert.equal((await signUp(email, planted)).data.session, null);
    assert.equal(await passwordError(email, planted), 'email_not_confirmed');

    // Within a minute, Auth refuses the owner. The planted password is removed only when it accepts.
    assert.equal((await askToRegister(email)).error?.code, 'over_email_send_rate_limit');
    const owner = await ownerRegisters(email);
    assert.equal(await passwordError(email, planted), 'invalid_credentials');

    const own = newPassword();
    assert.equal((await owner.auth.updateUser({ password: own })).error, null);
    assert.equal(
      (await owner.rpc('complete_registration', { new_full_name: 'Owner' })).error,
      null,
    );
    assert.equal(await passwordError(email, planted), 'invalid_credentials');
    assert.equal(await passwordError(email, own), undefined);
  });

  await t.test('a planted password never works when the owner resets it instead', async () => {
    const email = emailFor('recovered');
    const planted = newPassword();
    await signUp(email, planted);
    const { id } = await readEmail(email);
    await passEmailLimit(email);
    assert.equal((await askToRecover(email)).error, null);
    const { code } = await readEmail(email, [id]);
    const { error } = await newClient().auth.verifyOtp({ email, token: code, type: 'recovery' });
    assert.equal(error, null);
    // The owner stops here, without choosing a password.
    assert.equal(await passwordError(email, planted), 'invalid_credentials');
  });

  await t.test('a session older than a day cannot set a new password by itself', async () => {
    const { id, email, password } = await existingUser('old-session');
    const client = newClient();
    assert.equal((await client.auth.signInWithPassword({ email, password })).error, null);
    await changeLocalDatabase([
      `update auth.sessions set created_at = now() - interval '25 hours' where user_id = '${id}'`,
    ]);
    const { error } = await client.auth.updateUser({ password: newPassword() });
    assert.equal(error?.code, 'reauthentication_needed');
    assert.equal(await passwordError(email, password), undefined);
  });

  await t.test('an account cannot be moved to the email address of someone else', async () => {
    const attacker = await existingUser('mover');
    const target = emailFor('moved-to');
    const client = newClient();
    assert.equal((await client.auth.signInWithPassword(attacker)).error, null);
    assert.equal((await client.auth.updateUser({ email: target })).error, null);
    // Vowed has no email change. Its emails give nobody anything to confirm one with.
    for (const address of [attacker.email, target]) {
      const { html, code } = await readEmail(address);
      assert.equal(code, undefined);
      assert.doesNotMatch(html, /<a\s|\/verify|token|\d{8}/i);
      assert.ok(!html.includes(attacker.email) && !html.includes(target));
    }
    assert.equal(await passwordError(target, attacker.password), 'invalid_credentials');
  });

  await t.test(
    'a password planted after the request never works with the newest code',
    async () => {
      const email = emailFor('newest');
      const planted = newPassword();
      assert.equal((await askToRegister(email)).error, null);
      const { id } = await readEmail(email);
      await passEmailLimit(email);
      assert.equal((await signUp(email, planted)).error, null);
      // The owner uses the email that the attacker caused, without asking again.
      const { code } = await readEmail(email, [id]);
      const { error } = await newClient().auth.verifyOtp({ email, token: code, type: 'email' });
      assert.equal(error, null);
      assert.equal(await passwordError(email, planted), 'invalid_credentials');
    },
  );

  await t.test('a password planted between the request and the code never works', async () => {
    const email = emailFor('between');
    const planted = newPassword();
    assert.equal((await askToRegister(email)).error, null);
    await signUp(email, planted);
    await passEmailLimit(email);
    await signUp(email, planted);
    await ownerRegisters(email);
    assert.equal(await passwordError(email, planted), 'invalid_credentials');
    await signUp(email, planted);
    assert.equal(await passwordError(email, planted), 'invalid_credentials');
  });

  await t.test('a password planted on an invited address never works', async () => {
    const email = emailFor('invited-planted');
    const planted = newPassword();
    const { data: invited } = await trusted.auth.admin.generateLink({ type: 'invite', email });
    await passEmailLimit(email);
    assert.equal((await signUp(email, planted)).error, null);
    assert.equal(await passwordError(email, planted), 'invalid_credentials');

    // The sign-up replaced the invitation link, so the customer uses a code.
    const link = { token_hash: invited.properties.hashed_token, type: 'invite' };
    assert.equal((await newClient().auth.verifyOtp(link)).error?.code, 'otp_expired');
    const { id } = await readEmail(email);
    await passEmailLimit(email);
    assert.equal((await askToRecover(email)).error, null);
    const { code } = await readEmail(email, [id]);
    const { data } = await newClient().auth.verifyOtp({ email, token: code, type: 'recovery' });
    assert.equal(data.user.id, invited.user.id);
    assert.equal(await passwordError(email, planted), 'invalid_credentials');
  });

  await t.test('an owner who stops after the code can continue, and nobody else can', async () => {
    const email = emailFor('stopped');
    const planted = newPassword();
    await signUp(email, planted);
    const stopped = await ownerRegisters(email);
    await signUp(email, planted);
    assert.equal(await passwordError(email, planted), 'invalid_credentials');

    await passEmailLimit(email);
    const later = await ownerRegisters(email);
    const own = newPassword();
    assert.equal((await later.auth.updateUser({ password: own })).error, null);
    assert.equal(await passwordError(email, own), undefined);
    assert.equal(await passwordError(email, planted), 'invalid_credentials');
    // Saving the password ends the session that was left open.
    const refused = await stopped.rpc('complete_registration', { new_full_name: 'Stopped' });
    assert.equal(refused.error?.code, '42501');
  });

  await t.test(
    'a deactivated customer gets in neither with a password nor with a code',
    async () => {
      const { id, email, password } = await existingUser('deactivated');
      const customer = { user_id: id, full_name: 'Deactivated', role: 'COUPLE' };
      assert.equal((await trusted.from('mst_profile').insert(customer)).error, null);
      // The code was sent just before the Admin deactivated the account.
      assert.equal((await askToRecover(email)).error, null);
      const { code } = await readEmail(email);
      const ban = await trusted.auth.admin.updateUserById(id, { ban_duration: '1h' });
      assert.equal(ban.error, null);
      assert.equal(await passwordError(email, password), 'user_banned');
      const { data, error } = await newClient().auth.verifyOtp({
        email,
        token: code,
        type: 'recovery',
      });
      assert.deepEqual([error?.code, data.session], ['user_banned', null]);
    },
  );

  await t.test('a planted password never works when both register at the same moment', async () => {
    const attempts = Array.from({ length: 30 }, async (_, attempt) => {
      const email = emailFor(`race-${attempt}`);
      const planted = newPassword();
      const plant = () => signUp(email, planted);
      const [, owner] = await Promise.all([
        attempt % 2 ? Promise.all([plant(), plant()]) : plant(),
        ownerRegisters(email),
      ]);
      await plant();
      assert.equal(await passwordError(email, planted), 'invalid_credentials');
      assert.equal((await owner.auth.getUser()).data.user.email, email);
    });
    await Promise.all(attempts);
  });
});
