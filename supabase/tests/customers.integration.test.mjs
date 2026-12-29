import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { sendInvitation } from '../functions/_shared/invitation.mts';
import { provisionCustomer } from '../functions/create-customer/provision-customer.mts';
import { createEventFixtures, dateFromToday } from './event-fixtures.mjs';
import {
  changeLocalDatabase,
  clientOptions,
  localUrl,
  newPassword,
  queryLocalDatabase,
  readLocalKeys,
} from './local-supabase.mjs';

const mailpitUrl = 'http://127.0.0.1:54324';
const customerFields = [
  'activated_at',
  'can_delete',
  'can_resend_invitation',
  'created_at',
  'email',
  'full_name',
  'invitation_sent_at',
  'invitation_status',
  'is_active',
  'resend_available_at',
  'self_registered',
  'user_id',
];

/** Waits for an invitation other than the ones already seen, and returns its message ID. */
async function findInvite(email, seen = []) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const response = await fetch(
      `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    assert.ok(response.ok, 'Mailpit search failed');
    const { messages } = await response.json();
    const invite = messages?.find(
      ({ ID, To }) => !seen.includes(ID) && To.some(({ Address }) => Address === email),
    );
    if (invite) {
      return invite.ID;
    }
    await sleep(200);
  }
  assert.fail('Mailpit did not receive the customer invitation');
}

async function readTokenHash(mailId) {
  const response = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(mailId)}`);
  assert.ok(response.ok);
  const { HTML: html } = await response.json();
  return html.match(/token_hash=([^&"]+)/)[1];
}

test('local customer management', async (t) => {
  const { publishableKey, secretKey } = await readLocalKeys();
  const trusted = createClient(localUrl, secretKey, clientOptions);
  const userIds = new Set();
  const mailIds = [];
  const runId = randomUUID();
  const emailFor = (label) => `vow8-${label}-${runId}@example.test`;

  t.after(async () => {
    const deleted = await Promise.all([...userIds].map((id) => trusted.auth.admin.deleteUser(id)));
    assert.ok(
      deleted.every(({ error }) => !error || error.code === 'user_not_found'),
      'Customer fixtures could not all be removed',
    );
    if (mailIds.length) {
      const response = await fetch(`${mailpitUrl}/api/v1/messages`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ IDs: mailIds }),
      });
      assert.ok(response.ok, 'Test invitation could not be removed from Mailpit');
    }
  });

  async function account(label, role) {
    const email = emailFor(label);
    const password = role ? newPassword() : undefined;
    const { data, error } = await trusted.auth.admin.createUser({
      email,
      password,
      email_confirm: Boolean(role),
    });
    assert.ok(!error && data.user, `Could not create ${label} fixture`);
    userIds.add(data.user.id);
    if (!role) {
      return { id: data.user.id, email };
    }

    const profile = await trusted
      .from('mst_profile')
      .insert({ user_id: data.user.id, full_name: `Fixture ${label}`, role });
    assert.equal(profile.error, null);
    const client = createClient(localUrl, publishableKey, clientOptions);
    const signedIn = await client.auth.signInWithPassword({ email, password });
    assert.ok(!signedIn.error && signedIn.data.session, `Could not sign in ${label} fixture`);
    return { id: data.user.id, client, token: signedIn.data.session.access_token };
  }

  async function post(path, body, token) {
    const headers = { apikey: publishableKey, 'Content-Type': 'application/json' };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    }
    const response = await fetch(`${localUrl}${path}`, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
    });
    return { status: response.status, body: await response.json() };
  }

  const create = (body, token) => post('/functions/v1/create-customer', body, token);
  const resend = (id, token) => post('/functions/v1/resend-invitation', { customer_id: id }, token);
  const rpc = (name, body, token) => post(`/rest/v1/rpc/${name}`, body, token);
  async function readCustomer(id) {
    const { status, body } = await rpc('get_customer', { customer_id: id }, admin.token);
    assert.equal(status, 200);
    return body[0];
  }
  const admin = await account('admin', 'ADMIN');
  const couple = await account('couple', 'COUPLE');
  const existing = await account('unconfirmed');
  const customerEmail = emailFor('customer');
  const input = { email: customerEmail, full_name: '  Customer Fixture  ' };
  let customerId;

  await t.test(
    'anonymous and Couple callers are denied even with Admin user metadata',
    async () => {
      assert.equal((await create(input)).status, 401);
      assert.equal((await create(input, 'invalid-session')).status, 401);

      const metadata = await couple.client.auth.updateUser({ data: { role: 'ADMIN' } });
      assert.equal(metadata.error, null);
      const refreshed = await couple.client.auth.refreshSession();
      assert.ok(!refreshed.error && refreshed.data.session);
      couple.token = refreshed.data.session.access_token;
      assert.equal((await create(input, couple.token)).status, 403);
      assert.equal((await rpc('list_customers', {}, couple.token)).status, 403);
      assert.equal((await rpc('list_customers', {})).status, 401);

      for (const [name, body] of [
        ['start_invitation_resend', { customer_id: couple.id }],
        ['set_customer_active', { customer_id: couple.id, active: false }],
        ['delete_customer', { customer_id: couple.id }],
      ]) {
        assert.equal((await rpc(name, body)).status, 401, name);
        assert.equal((await rpc(name, body, couple.token)).status, 403, name);
        // An Admin is not a customer, so these actions cannot reach Admin accounts.
        const onAdmin = await rpc(name, { ...body, customer_id: admin.id }, admin.token);
        assert.equal(onAdmin.status, 404, name);
      }
      assert.equal((await resend(couple.id)).status, 401);
      assert.equal((await resend(couple.id, couple.token)).status, 403);
      assert.equal((await admin.client.from('vw_customer').select('email')).error?.code, '42501');
      const selfActivation = await couple.client
        .from('mst_profile')
        .update({ invitation_status: 'SENT' })
        .eq('user_id', couple.id);
      assert.equal(selfActivation.error?.code, '42501');
    },
  );

  await t.test(
    'validation rejects unknown fields and existing unconfirmed identities',
    async () => {
      for (const badInput of [
        { ...input, email: 'bad-email' },
        { ...input, full_name: ' ' },
        { ...input, full_name: 'a'.repeat(121) },
        { ...input, role: 'ADMIN' },
        { ...input, user_id: admin.id },
      ]) {
        const result = await create(badInput, admin.token);
        assert.equal(result.status, 400);
        assert.equal(result.body.code, 'INVALID_CUSTOMER');
      }

      const duplicate = await create({ ...input, email: existing.email }, admin.token);
      assert.equal(duplicate.status, 409);
      assert.equal(duplicate.body.code, 'EMAIL_EXISTS');
      const original = await trusted.auth.admin.getUserById(existing.id);
      assert.equal(original.data.user?.email, existing.email);
      assert.deepEqual(
        (await trusted.from('mst_profile').select('user_id').eq('user_id', existing.id)).data,
        [],
      );
    },
  );

  await t.test('Admin creates a Couple account and the Mailpit invite activates it', async () => {
    const result = await create(input, admin.token);
    assert.equal(result.status, 201);
    customerId = result.body.user_id;
    const identity = await trusted.auth.admin.getUserById(customerId);
    assert.equal(identity.data.user?.email, customerEmail);
    userIds.add(customerId);

    assert.deepEqual(Object.keys(result.body).sort(), [
      'created_at',
      'email',
      'full_name',
      'invitation_status',
      'user_id',
    ]);
    assert.equal(result.body.email, customerEmail);
    assert.equal(result.body.full_name, 'Customer Fixture');
    assert.equal(result.body.invitation_status, 'SENT');
    const saved = await readCustomer(customerId);
    assert.equal(saved.invitation_status, 'SENT', 'The status must survive a page refresh');
    assert.ok(saved.invitation_sent_at);
    assert.equal(saved.activated_at, null);

    const profile = await trusted
      .from('mst_profile')
      .select('role')
      .eq('user_id', customerId)
      .single();
    assert.equal(profile.data?.role, 'COUPLE');
    const duplicate = await create(input, admin.token);
    assert.equal(duplicate.status, 409);
    assert.equal(duplicate.body.code, 'EMAIL_EXISTS');

    const mailId = await findInvite(customerEmail);
    mailIds.push(mailId);
    const response = await fetch(`${mailpitUrl}/api/v1/message/${encodeURIComponent(mailId)}`);
    assert.ok(response.ok);
    const { HTML: html, Subject: subject } = await response.json();
    assert.equal(subject, 'Set up your Vowed account');
    const inviteHref = [...html.matchAll(/href="([^"]+)"/g)].find(([, href]) =>
      href.includes('/activate-account'),
    )?.[1];
    assert.ok(inviteHref, 'Invitation activation link is missing');
    assert.match(html, /<img src="http:\/\/localhost:4200\/images\/vowed-logo-email\.png"/);
    // The link opens the app, not Auth, so opening it does not use up the invitation.
    const invite = new URL(inviteHref.replaceAll('&amp;', '&'));
    assert.equal(invite.origin, 'http://localhost:4200');
    assert.equal(invite.pathname, '/activate-account');
    assert.equal(invite.searchParams.get('type'), 'invite');
    const tokenHash = invite.searchParams.get('token_hash');
    assert.ok(tokenHash, 'Invitation token is missing');

    const customer = createClient(localUrl, publishableKey, clientOptions);
    const password = newPassword();
    const beforeActivation = await customer.auth.signInWithPassword({
      email: customerEmail,
      password,
    });
    assert.ok(beforeActivation.error, 'An invited customer must not sign in before activation');

    const unknownLink = await customer.auth.verifyOtp({
      token_hash: 'unknown-token-hash',
      type: 'invite',
    });
    assert.equal(unknownLink.error?.status, 403);
    assert.equal(unknownLink.error?.code, 'otp_expired');

    const activated = await customer.auth.verifyOtp({ token_hash: tokenHash, type: 'invite' });
    assert.ok(
      !activated.error && activated.data.user?.id === customerId,
      'Auth could not activate the invitation',
    );
    assert.equal(
      (await readCustomer(customerId)).invitation_status,
      'SENT',
      'Using the link alone must not count as activation',
    );
    for (const weak of ['Nine12345', 'onlyletters', '0123456789']) {
      const refusal = await customer.auth.updateUser({ password: weak });
      assert.equal(refusal.error?.code, 'weak_password', weak);
    }
    assert.equal((await readCustomer(customerId)).invitation_status, 'SENT');
    assert.equal((await customer.auth.updateUser({ password })).error, null);
    const activatedCustomer = await readCustomer(customerId);
    assert.equal(activatedCustomer.invitation_status, 'ACTIVATED');
    assert.ok(activatedCustomer.activated_at);
    assert.equal(activatedCustomer.can_resend_invitation, false);
    const refused = await resend(customerId, admin.token);
    assert.equal(refused.status, 409);
    assert.equal(refused.body.code, 'INVITATION_NOT_ALLOWED');
    await customer.auth.signOut({ scope: 'local' });

    const reused = await createClient(localUrl, publishableKey, clientOptions).auth.verifyOtp({
      token_hash: tokenHash,
      type: 'invite',
    });
    assert.equal(reused.error?.code, 'otp_expired', 'A used invitation must be rejected');

    const signedIn = await customer.auth.signInWithPassword({ email: customerEmail, password });
    assert.ok(
      !signedIn.error && signedIn.data.user?.id === customerId,
      'Activated customer could not sign in',
    );
  });

  assert.ok(customerId, 'The customer fixture is required for directory checks');

  await t.test(
    'Admins can list and read only customer fields, with bounded pagination',
    async () => {
      const list = await rpc('list_customers', { page_limit: 100, page_offset: 0 }, admin.token);
      assert.equal(list.status, 200);
      assert.ok(list.body.some(({ user_id }) => user_id === customerId));
      assert.ok(list.body.every(({ user_id }) => user_id !== admin.id));
      assert.ok(
        list.body.every(
          (customer) => Object.keys(customer).sort().join() === customerFields.join(),
        ),
      );

      const page = await rpc('list_customers', { page_limit: 1, page_offset: 1 }, admin.token);
      assert.equal(page.status, 200);
      assert.deepEqual(page.body, list.body.slice(1, 2));
      for (const pagination of [{ page_limit: 101 }, { page_limit: null }, { page_offset: -1 }]) {
        assert.equal((await rpc('list_customers', pagination, admin.token)).status, 400);
      }

      const detail = await rpc('get_customer', { customer_id: customerId }, admin.token);
      assert.equal(detail.status, 200);
      assert.deepEqual(
        detail.body,
        list.body.filter(({ user_id }) => user_id === customerId),
      );
      assert.equal((await rpc('get_customer', { customer_id: admin.id }, admin.token)).status, 404);
      assert.equal(
        (await rpc('get_customer', { customer_id: randomUUID() }, admin.token)).status,
        404,
      );
      assert.equal(
        (await rpc('get_customer', { customer_id: customerId }, couple.token)).status,
        403,
      );
      assert.deepEqual(
        (await couple.client.from('mst_profile').select('user_id').eq('user_id', customerId)).data,
        [],
      );
    },
  );

  await t.test(
    'only a customer name can be changed through the Admin update operation',
    async () => {
      const body = { customer_id: customerId, new_full_name: '  Updated Couple  ' };
      assert.equal((await rpc('update_customer', body, couple.token)).status, 403);
      assert.equal(
        (await rpc('update_customer', { ...body, new_full_name: ' ' }, admin.token)).status,
        400,
      );
      assert.equal(
        (await rpc('update_customer', { ...body, customer_id: admin.id }, admin.token)).status,
        404,
      );
      for (const extra of [{ role: 'ADMIN' }, { user_id: couple.id }, { email: existing.email }]) {
        assert.equal(
          (await rpc('update_customer', { ...body, ...extra }, admin.token)).status,
          404,
        );
      }
      const updated = await rpc('update_customer', body, admin.token);
      assert.equal(updated.status, 200);
      assert.equal(updated.body[0].full_name, 'Updated Couple');
      assert.equal(updated.body[0].email, customerEmail);
      const stored = await trusted
        .from('mst_profile')
        .select('role')
        .eq('user_id', customerId)
        .single();
      assert.equal(stored.data?.role, 'COUPLE');
      assert.equal(
        (
          await admin.client
            .from('mst_profile')
            .update({ full_name: 'Bypass' })
            .eq('user_id', customerId)
        ).error?.code,
        '42501',
      );
    },
  );

  function simulateUpstreamFailure(intercept) {
    return createClient(localUrl, secretKey, {
      ...clientOptions,
      global: {
        fetch: (input, init) =>
          intercept(
            new URL(input instanceof Request ? input.url : input).pathname,
            init?.method ?? (input instanceof Request ? input.method : 'GET'),
            () => fetch(input, init),
          ),
      },
    });
  }

  function simulatedError() {
    return Response.json(
      { code: 'test_failure', message: 'Simulated upstream failure' },
      { status: 502 },
    );
  }

  await t.test(
    'a lost Auth creation response is recovered by the generated identity ID',
    async () => {
      const userId = randomUUID();
      userIds.add(userId);
      const client = simulateUpstreamFailure(async (path, method, send) => {
        if (path === '/auth/v1/admin/users' && method === 'POST') {
          assert.ok(
            (await send()).ok,
            'Auth must create the identity before simulating a lost response',
          );
          return simulatedError();
        }
        return path === '/auth/v1/invite' ? simulatedError() : send();
      });
      const result = await provisionCustomer(
        client,
        { email: emailFor('recovered'), fullName: 'Recovered Fixture' },
        userId,
      );

      assert.equal(result.status, 201);
      assert.equal(result.body.user_id, userId);
      assert.equal(
        (await trusted.from('mst_profile').select('role').eq('user_id', userId).single()).data
          ?.role,
        'COUPLE',
      );
    },
  );

  await t.test('a failed profile insert removes only the newly created Auth identity', async () => {
    const userId = randomUUID();
    userIds.add(userId);
    const client = simulateUpstreamFailure((path, method, send) => {
      return path === '/rest/v1/mst_profile' && method === 'POST' ? simulatedError() : send();
    });
    const result = await provisionCustomer(
      client,
      { email: emailFor('reverted'), fullName: 'Reverted Fixture' },
      userId,
    );
    assert.equal(result.status, 502);
    assert.equal(result.body.code, 'PROFILE_CREATE_FAILED');
    assert.equal((await trusted.auth.admin.getUserById(userId)).error?.code, 'user_not_found');
    assert.equal(
      (await trusted.auth.admin.getUserById(existing.id)).data.user?.email,
      existing.email,
    );
  });

  await t.test(
    'a lost insert response and a lost invite response keep the customer as PENDING',
    async () => {
      const userId = randomUUID();
      userIds.add(userId);
      const client = simulateUpstreamFailure(async (path, method, send) => {
        if (path === '/rest/v1/mst_profile' && method === 'POST') {
          assert.ok(
            (await send()).ok,
            'The test profile insert must commit before simulating a lost response',
          );
          return simulatedError();
        }
        return path === '/auth/v1/invite' ? simulatedError() : send();
      });
      const result = await provisionCustomer(
        client,
        { email: emailFor('pending'), fullName: 'Pending Fixture' },
        userId,
      );
      assert.equal(result.status, 201);
      assert.equal(result.body.invitation_status, 'PENDING');
      assert.equal((await readCustomer(userId)).invitation_status, 'PENDING');
      assert.equal(
        (await trusted.from('mst_profile').select('role').eq('user_id', userId).single()).data
          ?.role,
        'COUPLE',
      );
      assert.equal((await trusted.auth.admin.getUserById(userId)).data.user?.id, userId);
    },
  );

  await t.test(
    'failed compensation is reported and the unprofiled account has no portal role',
    async () => {
      const userId = randomUUID();
      userIds.add(userId);
      const client = simulateUpstreamFailure((path, method, send) => {
        if (
          (path === '/rest/v1/mst_profile' && method === 'POST') ||
          (path === `/auth/v1/admin/users/${userId}` && method === 'DELETE')
        ) {
          return simulatedError();
        }
        return send();
      });
      const result = await provisionCustomer(
        client,
        { email: emailFor('review'), fullName: 'Review Fixture' },
        userId,
      );
      assert.equal(result.status, 500);
      assert.equal(result.body.code, 'PROVISIONING_REVIEW_REQUIRED');
      assert.equal(result.body.request_id, userId);
      assert.equal((await trusted.auth.admin.getUserById(userId)).data.user?.id, userId);
      assert.deepEqual(
        (await trusted.from('mst_profile').select('role').eq('user_id', userId)).data,
        [],
      );
    },
  );

  /** Creates a customer whose first invitation is refused by Auth. */
  async function createFailedCustomer(label) {
    const userId = randomUUID();
    userIds.add(userId);
    const email = emailFor(label);
    const client = simulateUpstreamFailure((path, _method, send) =>
      path === '/auth/v1/invite'
        ? Response.json({ code: 'unexpected_failure', msg: 'Email failed' }, { status: 500 })
        : send(),
    );
    const result = await provisionCustomer(client, { email, fullName: 'Invited Fixture' }, userId);
    assert.equal(result.status, 201);
    assert.equal(result.body.invitation_status, 'FAILED');
    return { id: userId, email };
  }
  /** Moves the last attempt into the past, instead of waiting for the resend limit. */
  const passResendLimit = (id) =>
    changeLocalDatabase([
      `update public.mst_profile set invitation_attempted_at = now() - interval '5 minutes'
       where user_id = '${id}'`,
    ]);
  const newClient = () => createClient(localUrl, publishableKey, clientOptions);
  const useLink = (client, tokenHash) =>
    client.auth.verifyOtp({ token_hash: tokenHash, type: 'invite' });

  await t.test(
    'failed and unfinished invitations can be sent again, within the limit',
    async () => {
      const { id, email } = await createFailedCustomer('failed');
      const failed = await readCustomer(id);
      assert.equal(failed.invitation_status, 'FAILED');
      assert.equal(failed.invitation_sent_at, null);
      assert.equal(failed.can_resend_invitation, true);

      const tooSoon = await resend(id, admin.token);
      assert.equal(tooSoon.status, 429);
      assert.equal(tooSoon.body.code, 'INVITATION_TOO_SOON');
      assert.equal((await readCustomer(id)).invitation_status, 'FAILED');

      await passResendLimit(id);
      // Two Admins press the button at once: only one email is sent.
      const attempts = await Promise.all([resend(id, admin.token), resend(id, admin.token)]);
      assert.deepEqual(attempts.map(({ status }) => status).sort(), [200, 429]);
      const sent = attempts.find(({ status }) => status === 200);
      assert.deepEqual(sent.body, { invitation_status: 'SENT' });
      const firstMail = await findInvite(email);
      mailIds.push(firstMail);

      const resent = await readCustomer(id);
      assert.equal(resent.invitation_status, 'SENT');
      assert.ok(resent.invitation_sent_at);
      assert.equal(resent.email, email);
      assert.equal(
        (await queryLocalDatabase(`select id from auth.users where email = '${email}'`)).length,
        1,
      );

      // The customer used the link but never saved a password.
      const oldLink = await readTokenHash(firstMail);
      const abandoned = newClient();
      assert.equal((await useLink(abandoned, oldLink)).error, null);
      await passResendLimit(id);
      assert.deepEqual((await resend(id, admin.token)).body, { invitation_status: 'SENT' });

      const password = newPassword();
      assert.ok((await abandoned.auth.updateUser({ password })).error, 'The old session must end');
      assert.equal((await useLink(newClient(), oldLink)).error?.code, 'otp_expired');

      const secondMail = await findInvite(email, [firstMail]);
      mailIds.push(secondMail);
      const customer = newClient();
      assert.equal((await useLink(customer, await readTokenHash(secondMail))).error, null);
      assert.equal((await customer.auth.updateUser({ password })).error, null);
      assert.equal((await newClient().auth.signInWithPassword({ email, password })).error, null);
      assert.equal((await readCustomer(id)).invitation_status, 'ACTIVATED');
    },
  );

  await t.test('inviting a customer who was just deleted leaves no login behind', async () => {
    const email = emailFor('stray');
    assert.equal(await sendInvitation(trusted, randomUUID(), email), 'PENDING');
    mailIds.push(await findInvite(email));
    assert.deepEqual(
      await queryLocalDatabase(`select id from auth.users where email = '${email}'`),
      [],
    );
  });

  await t.test('invalid resend requests are refused', async () => {
    assert.equal((await resend('not-a-uuid', admin.token)).status, 400);
    assert.equal((await resend(undefined, admin.token)).status, 400);
    const missing = await resend(randomUUID(), admin.token);
    assert.equal(missing.status, 404);
    assert.equal(missing.body.code, 'CUSTOMER_NOT_FOUND');
    // This account existed before invitations were recorded, and it already signs in.
    const unknown = await readCustomer(couple.id);
    assert.equal(unknown.invitation_status, 'UNKNOWN');
    assert.equal(unknown.can_resend_invitation, false);
    assert.equal((await resend(couple.id, admin.token)).body.code, 'INVITATION_NOT_ALLOWED');
  });

  const setActive = (id, active) =>
    rpc('set_customer_active', { customer_id: id, active }, admin.token);
  const historyOf = (id) =>
    queryLocalDatabase(
      `select action, actor_user_id, details::text from public.aud_activity_log
       where customer_id = '${id}' order by id`,
    );
  t.after(() =>
    changeLocalDatabase([
      `delete from public.aud_activity_log where actor_user_id = '${admin.id}'`,
    ]),
  );

  await t.test('a deactivated customer is locked out at once and can be reactivated', async () => {
    const customer = await account('deactivated', 'COUPLE');
    const email = emailFor('deactivated');
    const password = newPassword();
    assert.equal((await customer.client.auth.updateUser({ password })).error, null);
    const readOwnProfile = () => customer.client.from('mst_profile').select('role');
    assert.equal((await readOwnProfile()).data.length, 1);

    const deactivated = await setActive(customer.id, false);
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.body[0].is_active, false);
    assert.equal((await setActive(customer.id, false)).status, 200, 'Repeating it is harmless');

    assert.deepEqual((await readOwnProfile()).data, [], 'An issued token must lose access');
    assert.ok((await customer.client.auth.refreshSession()).error);
    const signIn = () => newClient().auth.signInWithPassword({ email, password });
    assert.equal((await signIn()).error?.code, 'user_banned');

    const reactivated = await setActive(customer.id, true);
    assert.equal(reactivated.body[0].is_active, true);
    assert.equal((await signIn()).error, null);
    const history = await historyOf(customer.id);
    assert.deepEqual(
      history.map(({ action, actor_user_id }) => [action, actor_user_id]),
      [
        ['customer_deactivated', admin.id],
        ['customer_reactivated', admin.id],
      ],
    );
  });

  await t.test('deactivation also stops an open invitation', async () => {
    const { id, email } = await createFailedCustomer('stopped');
    await passResendLimit(id);
    assert.equal((await resend(id, admin.token)).status, 200);
    const mailId = await findInvite(email);
    mailIds.push(mailId);
    await setActive(id, false);
    await passResendLimit(id);

    assert.equal((await resend(id, admin.token)).body.code, 'INVITATION_NOT_ALLOWED');
    const client = newClient();
    const opened = await useLink(client, await readTokenHash(mailId));
    const password = newPassword();
    const saved = opened.error ?? (await client.auth.updateUser({ password })).error;
    assert.ok(saved, 'A deactivated customer must not activate the account');
    assert.notEqual((await readCustomer(id)).invitation_status, 'ACTIVATED');
  });

  await t.test('a customer without records can be deleted, and the history remains', async () => {
    const customer = await account('deleted', 'COUPLE');
    assert.equal((await readCustomer(customer.id)).can_delete, true);
    const remove = () => rpc('delete_customer', { customer_id: customer.id }, admin.token);
    const { data: own } = await customer.client.from('mst_profile').select('role');
    assert.equal(own.length, 1);
    const response = await fetch(`${localUrl}/rest/v1/rpc/delete_customer`, {
      method: 'POST',
      headers: {
        apikey: publishableKey,
        Authorization: `Bearer ${admin.token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ customer_id: customer.id }),
    });
    assert.equal(response.status, 204);

    assert.equal((await trusted.auth.admin.getUserById(customer.id)).error?.code, 'user_not_found');
    const profile = await trusted.from('mst_profile').select('role').eq('user_id', customer.id);
    assert.deepEqual(profile.data, []);
    assert.equal((await remove()).status, 404);

    // The token issued before the deletion is still unexpired.
    assert.deepEqual((await customer.client.from('mst_profile').select('role')).data, []);
    assert.deepEqual((await customer.client.from('mst_event').select('id')).data, []);
    const request = await customer.client.rpc('submit_booking_request', {
      target_package_id: randomUUID(),
      new_event_name: 'Nikah',
      new_event_date: dateFromToday(60),
      new_venue_name: 'Dewan Seri',
      attendance: 200,
      new_contact_phone: '60123456789',
      chosen_addons: [],
      reviewed_total_sen: 0,
    });
    assert.equal(request.error?.details, 'CUSTOMER_NOT_FOUND');
    assert.ok((await customer.client.auth.getUser()).error);
    assert.equal((await resend(couple.id, customer.token)).status, 401);

    const [entry, ...others] = await historyOf(customer.id);
    assert.deepEqual(others, []);
    assert.equal(entry.action, 'customer_deleted');
    assert.equal(entry.actor_user_id, admin.id);
    assert.equal(JSON.parse(entry.details).full_name, 'Fixture deleted');
  });
});

test('customers with business records cannot be deleted', async (t) => {
  const { admin, couple, otherCouple, basic, book, record, bookingFor, signInAs, trusted } =
    await createEventFixtures(t, 'customer-records');
  const remove = (id) => admin.client.rpc('delete_customer', { customer_id: id });

  const eventId = await book(couple);
  await record(otherCouple);

  for (const { id } of [couple, otherCouple]) {
    const { error, status } = await remove(id);
    assert.equal(status, 409);
    assert.equal(error.details, 'CUSTOMER_HAS_RECORDS');
    const { data } = await admin.client.rpc('get_customer', { customer_id: id });
    assert.equal(data[0].can_delete, false);
    // The database also refuses when someone deletes the login in the dashboard or the Admin API.
    assert.notEqual((await trusted.auth.admin.deleteUser(id)).error, null);
    assert.equal((await trusted.auth.admin.getUserById(id)).error, null);
  }
  const purchases = await admin.client
    .from('trn_event_purchase')
    .select('id')
    .eq('event_id', eventId);
  assert.equal(purchases.data.length, 1);

  await t.test('a deletion waits for a booking request that is still being saved', async () => {
    const customer = await signInAs('COUPLE', 'racing');
    const saving = changeLocalDatabase([
      `insert into public.trn_booking_request
         (customer_id, package_id, event_name, event_date, venue_name, expected_attendance)
       values ('${customer.id}', '${basic.id}', 'Nikah', '${dateFromToday(60)}', 'Dewan', 200)`,
      'perform pg_sleep(5)',
    ]);
    let isWaiting = false;
    for (let attempt = 0; attempt < 10 && !isWaiting; attempt++) {
      const rows = await queryLocalDatabase(
        "select 1 from pg_stat_activity where wait_event = 'PgSleep' and query like '%" +
          customer.id +
          "%'",
      );
      isWaiting = rows.length > 0;
    }
    assert.ok(isWaiting, 'The request must be unsaved when the deletion starts');

    const { error } = await remove(customer.id);
    await saving;
    assert.equal(error?.details, 'CUSTOMER_HAS_RECORDS');
  });

  await t.test('booking and deleting at the same moment never loses the booking', async () => {
    for (let round = 0; round < 5; round++) {
      const customer = await signInAs('COUPLE', `both-${round}`);
      const [booking, deletion] = await Promise.all([
        admin.client.rpc('create_booking_request', bookingFor(customer)),
        remove(customer.id),
      ]);
      const codes = [booking.error?.details, deletion.error?.details];
      assert.ok(
        codes[0] === 'CUSTOMER_NOT_FOUND'
          ? codes[1] === undefined
          : codes[0] === undefined && codes[1] === 'CUSTOMER_HAS_RECORDS',
        `Unexpected outcome: ${codes}`,
      );
    }
  });

  await t.test('a ban from this app and one from the Auth Admin API mean the same', async () => {
    const customer = await signInAs('COUPLE', 'banned');
    const setActive = (active) =>
      admin.client.rpc('set_customer_active', { customer_id: customer.id, active });
    const bannedUntil = async () =>
      (await trusted.auth.admin.getUserById(customer.id)).data.user.banned_until;

    await trusted.auth.admin.updateUserById(customer.id, { ban_duration: '24h' });
    const { data } = await admin.client.rpc('get_customer', { customer_id: customer.id });
    assert.equal(data[0].is_active, false);
    assert.equal((await setActive(true)).error, null);
    assert.equal(await bannedUntil(), undefined);

    assert.equal((await setActive(false)).error, null);
    assert.ok(Date.parse(await bannedUntil()) > Date.now());
    const lifted = await trusted.auth.admin.updateUserById(customer.id, { ban_duration: 'none' });
    assert.equal(lifted.error, null);
    const after = await admin.client.rpc('get_customer', { customer_id: customer.id });
    assert.equal(after.data[0].is_active, true);
  });

  // Deactivating is the alternative, and it keeps the event but ends the couple's access to it.
  const readEvent = () => couple.client.from('mst_event').select('id').eq('id', eventId);
  assert.equal((await readEvent()).data.length, 1);
  const { error } = await admin.client.rpc('set_customer_active', {
    customer_id: couple.id,
    active: false,
  });
  assert.equal(error, null);
  assert.deepEqual((await readEvent()).data, []);
  const publish = await couple.client.rpc('publish_event', { target_event_id: eventId });
  assert.equal(publish.error?.details, 'EVENT_NOT_FOUND');
  const kept = await admin.client.from('mst_event').select('id').eq('id', eventId);
  assert.equal(kept.data.length, 1);
});
