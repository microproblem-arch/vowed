import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';
import { createClient } from '@supabase/supabase-js';
import { provisionCustomer } from '../functions/create-customer/provision-customer.mts';
import { clientOptions, localUrl, readLocalKeys } from './local-supabase.mjs';

const mailpitUrl = 'http://127.0.0.1:54324';
const customerFields = ['created_at', 'email', 'full_name', 'user_id'];

async function findInvite(email) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const response = await fetch(
      `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
    );
    assert.ok(response.ok, 'Mailpit search failed');
    const { messages } = await response.json();
    const invite = messages?.find((message) => message.To.some(({ Address }) => Address === email));
    if (invite) {
      return invite.ID;
    }
    await sleep(200);
  }
  assert.fail('Mailpit did not receive the customer invitation');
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
    const password = role ? randomBytes(24).toString('base64url') : undefined;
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
  const rpc = (name, body, token) => post(`/rest/v1/rpc/${name}`, body, token);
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

    assert.deepEqual(
      Object.keys(result.body).sort(),
      [...customerFields, 'invitation_status'].sort(),
    );
    assert.equal(result.body.email, customerEmail);
    assert.equal(result.body.full_name, 'Customer Fixture');
    assert.equal(result.body.invitation_status, 'invited');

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
    // The link opens the app, not Auth, so opening it does not use up the invitation.
    const invite = new URL(inviteHref.replaceAll('&amp;', '&'));
    assert.equal(invite.origin, 'http://localhost:4200');
    assert.equal(invite.pathname, '/activate-account');
    assert.equal(invite.searchParams.get('type'), 'invite');
    const tokenHash = invite.searchParams.get('token_hash');
    assert.ok(tokenHash, 'Invitation token is missing');

    const customer = createClient(localUrl, publishableKey, clientOptions);
    const password = randomBytes(24).toString('base64url');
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
    assert.equal((await customer.auth.updateUser({ password })).error, null);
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
    'a lost insert response and failed invite preserve the saved customer for follow-up',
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
      assert.equal(result.body.invitation_status, 'pending');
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
});
