import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { promisify } from 'node:util';
import { fileURLToPath } from 'node:url';
import { createClient } from '@supabase/supabase-js';

const localUrl = 'http://127.0.0.1:54321';
const clientOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
};

async function readLocalKeys() {
  const cli = fileURLToPath(
    new URL('../../node_modules/supabase/dist/supabase.js', import.meta.url),
  );
  try {
    const { stdout } = await promisify(execFile)(process.execPath, [
      cli,
      'status',
      '--output',
      'json',
    ]);
    const status = JSON.parse(stdout);
    if (
      status.API_URL !== localUrl ||
      !status.PUBLISHABLE_KEY?.startsWith('sb_publishable_') ||
      !status.SECRET_KEY?.startsWith('sb_secret_')
    ) {
      throw new Error('Invalid local status');
    }
    return status;
  } catch {
    throw new Error(
      'Start the Vowed Supabase stack on 127.0.0.1:54321 before running these tests.',
    );
  }
}

test('local Auth and profile permissions', async (t) => {
  const { PUBLISHABLE_KEY: publishableKey, SECRET_KEY: secretKey } = await readLocalKeys();
  const provisioner = createClient(localUrl, secretKey, clientOptions);
  const anonymous = createClient(localUrl, publishableKey, clientOptions);
  const createdUserIds = [];

  t.after(async () => {
    const deletions = await Promise.all(
      createdUserIds.map((id) => provisioner.auth.admin.deleteUser(id)),
    );
    assert.ok(
      deletions.every(({ error }) => error === null),
      'Test-owned accounts could not all be removed',
    );
  });

  async function provisionUser(label) {
    const email = `vow7-${label}-${randomUUID()}@example.test`;
    const password = randomBytes(24).toString('base64url');
    const { data, error } = await provisioner.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { role: 'ADMIN' },
    });
    assert.ok(!error && data.user, `Could not provision ${label} fixture (${error?.code})`);
    createdUserIds.push(data.user.id);
    return { id: data.user.id, email, password };
  }

  async function signIn(user) {
    const client = createClient(localUrl, publishableKey, clientOptions);
    const { data, error } = await client.auth.signInWithPassword({
      email: user.email,
      password: user.password,
    });
    assert.ok(!error && data.user?.id === user.id, `Fixture could not sign in (${error?.code})`);
    t.after(() => client.auth.dispose());
    return client;
  }

  const admin = await provisionUser('admin');
  const couple = await provisionUser('couple');
  const unassigned = await provisionUser('unassigned');
  const { error: profileError } = await provisioner.from('profiles').insert([
    { user_id: admin.id, full_name: 'Test Admin', role: 'ADMIN' },
    { user_id: couple.id, full_name: 'Test Couple', role: 'COUPLE' },
  ]);
  assert.equal(profileError, null, 'Trusted provisioning can insert profiles');

  const adminClient = await signIn(admin);
  const coupleClient = await signIn(couple);
  const unassignedClient = await signIn(unassigned);

  await t.test('local Auth rejects public registration and invalid credentials', async () => {
    const signup = await anonymous.auth.signUp({
      email: `vow7-signup-${randomUUID()}@example.test`,
      password: randomBytes(24).toString('base64url'),
    });
    if (signup.data.user) {
      createdUserIds.push(signup.data.user.id);
    }
    assert.equal(signup.error?.code, 'signup_disabled');

    const invalidLogin = await anonymous.auth.signInWithPassword({
      email: admin.email,
      password: randomBytes(24).toString('base64url'),
    });
    assert.equal(invalidLogin.error?.code, 'invalid_credentials');
  });

  await t.test(
    'anon is denied and each authenticated identity can read only its own profile',
    async () => {
      assert.equal((await anonymous.from('profiles').select('user_id')).error?.code, '42501');
      for (const [client, user, role] of [
        [adminClient, admin, 'ADMIN'],
        [coupleClient, couple, 'COUPLE'],
      ]) {
        const { data, error } = await client.from('profiles').select('user_id, role');
        assert.equal(error, null);
        assert.deepEqual(data, [{ user_id: user.id, role }]);
      }
      const { data, error } = await unassignedClient.from('profiles').select('user_id, role');
      assert.equal(error, null);
      assert.deepEqual(data, []);
    },
  );

  await t.test('browser clients cannot insert, update, or delete profiles', async () => {
    const insert = await unassignedClient.from('profiles').insert({
      user_id: unassigned.id,
      full_name: 'Unassigned Fixture',
      role: 'ADMIN',
    });
    assert.equal(insert.error?.code, '42501');

    const update = await coupleClient
      .from('profiles')
      .update({ role: 'ADMIN' })
      .eq('user_id', couple.id);
    assert.equal(update.error?.code, '42501');

    const deletion = await adminClient.from('profiles').delete().eq('user_id', admin.id);
    assert.equal(deletion.error?.code, '42501');
  });

  await t.test(
    'PostgreSQL enforces valid roles, names, and a unique identity reference',
    async () => {
      const invalidRole = await provisioner.from('profiles').insert({
        user_id: unassigned.id,
        full_name: 'Test Name',
        role: 'OWNER',
      });
      assert.equal(invalidRole.error?.code, '23514');

      const blankName = await provisioner.from('profiles').insert({
        user_id: unassigned.id,
        full_name: '   ',
        role: 'COUPLE',
      });
      assert.equal(blankName.error?.code, '23514');

      const duplicate = await provisioner.from('profiles').insert({
        user_id: admin.id,
        full_name: 'Test Name',
        role: 'ADMIN',
      });
      assert.equal(duplicate.error?.code, '23505');

      const noUser = await provisioner.from('profiles').insert({
        user_id: randomUUID(),
        full_name: 'Test Name',
        role: 'COUPLE',
      });
      assert.equal(noUser.error?.code, '23503');
    },
  );
});
