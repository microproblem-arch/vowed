import { createClient } from '@supabase/supabase-js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  clientOptions,
  findEmail,
  localUrl,
  mailpitUrl,
  newPassword,
  queryLocalDatabase,
  readLocalKeys,
  testCaptchaToken,
} from './local-supabase.mjs';

// Calls Auth directly, as an attacker would, so the pages cannot be what refuses a request.
// The local test secret accepts any token. That a wrong or used token is refused must be checked on staging.
test('Auth enforces the security check', async (t) => {
  const { publishableKey, secretKey } = await readLocalKeys();
  const trusted = createClient(localUrl, secretKey, clientOptions);
  const runId = randomUUID();
  const emailFor = (label) => `check-${label}-${runId}@example.test`;
  const email = emailFor('customer');
  const password = newPassword();
  const { data, error } = await trusted.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
  });
  assert.equal(error, null);
  t.after(async () => {
    const mine = await queryLocalDatabase(
      `select id from auth.users where email like 'check-%-${runId}@example.test'`,
    );
    for (const { id } of mine) {
      assert.equal((await trusted.auth.admin.deleteUser(id)).error, null);
    }
    const search = encodeURIComponent(`to:${runId}`);
    await fetch(`${mailpitUrl}/api/v1/search?query=${search}`, { method: 'DELETE' });
  });

  async function call(path, body, { token, method = 'POST', session } = {}) {
    const response = await fetch(`${localUrl}/auth/v1${path}`, {
      method,
      headers: {
        apikey: publishableKey,
        'content-type': 'application/json',
        ...(session && { authorization: `Bearer ${session}` }),
      },
      body: JSON.stringify({
        ...body,
        ...(token && { gotrue_meta_security: { captcha_token: token } }),
      }),
    });
    const text = await response.text();
    return { status: response.status, body: text ? JSON.parse(text) : null };
  }

  const newcomer = emailFor('newcomer');
  const requests = {
    'a password login': ['/token?grant_type=password', { email, password }],
    'a sign-up': ['/signup', { email: newcomer, password }],
    'a login or registration code': ['/otp', { email: newcomer, create_user: true }],
    'a recovery code': ['/recover', { email }],
    'sending the sign-up email again': ['/resend', { type: 'signup', email }],
  };
  for (const [name, [path, body]] of Object.entries(requests)) {
    await t.test(`refuses ${name} without a token`, async () => {
      for (const security of [undefined, {}, { captcha_token: '' }]) {
        const answer = await call(path, { ...body, gotrue_meta_security: security });
        assert.deepEqual([answer.status, answer.body.error_code], [400, 'captcha_failed']);
      }
    });
  }

  await t.test('a refused request creates no account and sends no email', async () => {
    const [{ accounts }] = await queryLocalDatabase(
      `select count(*)::int as accounts from auth.users where email = '${newcomer}'`,
    );
    assert.equal(accounts, 0);
    const search = encodeURIComponent(`to:${runId}`);
    const inbox = await fetch(`${mailpitUrl}/api/v1/search?query=${search}`);
    assert.equal((await inbox.json()).messages_count, 0);
  });

  await t.test('a login works with a token, and its session renews without one', async () => {
    const login = await call(
      '/token?grant_type=password',
      { email, password },
      { token: testCaptchaToken },
    );
    assert.equal(login.status, 200);
    const renewed = await call('/token?grant_type=refresh_token', {
      refresh_token: login.body.refresh_token,
    });
    assert.equal(renewed.status, 200);
    const changed = await call(
      '/user',
      { password: newPassword() },
      { method: 'PUT', session: renewed.body.access_token },
    );
    assert.equal(changed.status, 200);
  });

  await t.test('a code is asked for with a token and checked without one', async () => {
    assert.equal((await call('/recover', { email }, { token: testCaptchaToken })).status, 200);
    const id = await findEmail(email);
    const { HTML } = await (await fetch(`${mailpitUrl}/api/v1/message/${id}`)).json();
    const code = HTML.match(/>\s*(\d{8})\s*</)?.[1];
    const verified = await call('/verify', { type: 'recovery', email, token: code });
    assert.equal(verified.status, 200);
    assert.equal(verified.body.user.id, data.user.id);
  });

  await t.test('an invitation needs no token', async () => {
    const invited = emailFor('invited');
    const link = await trusted.auth.admin.generateLink({ type: 'invite', email: invited });
    assert.equal(link.error, null);
    const token_hash = link.data.properties.hashed_token;
    assert.equal((await call('/verify', { type: 'invite', token_hash })).status, 200);
  });

  await t.test('the publishable key cannot skip the check by calling itself trusted', async () => {
    const answer = await call(
      '/token?grant_type=password',
      { email, password },
      { session: publishableKey },
    );
    assert.equal(answer.body.error_code, 'captcha_failed');
  });
});
