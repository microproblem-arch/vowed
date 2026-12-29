import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { createClient } from '@supabase/supabase-js';
import {
  changeLocalDatabase,
  clientOptions,
  localUrl,
  newPassword,
  readLocalKeys,
} from './local-supabase.mjs';

test('local Auth and profile permissions', async (t) => {
  const { publishableKey, secretKey } = await readLocalKeys();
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
    const password = newPassword();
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
  const { error: profileError } = await provisioner.from('mst_profile').insert([
    { user_id: admin.id, full_name: 'Test Admin', role: 'ADMIN' },
    { user_id: couple.id, full_name: 'Test Couple', role: 'COUPLE' },
  ]);
  assert.equal(profileError, null, 'Trusted provisioning can insert profiles');

  const adminClient = await signIn(admin);
  const coupleClient = await signIn(couple);
  const unassignedClient = await signIn(unassigned);

  await t.test('a password from before the stricter rules still logs in', async () => {
    const user = await provisionUser('old-password');
    // Set in the database, because Auth no longer accepts it.
    await changeLocalDatabase([
      `update auth.users set encrypted_password = extensions.crypt('old123', extensions.gen_salt('bf'))
       where id = '${user.id}'`,
    ]);
    const client = await signIn({ ...user, password: 'old123' });
    assert.equal((await client.auth.refreshSession()).error, null);
    const weaker = await client.auth.updateUser({ password: 'old1234' });
    assert.equal(weaker.error?.code, 'weak_password', 'A new password must meet the rules');
    await signIn({ ...user, password: 'old123' });
  });

  await t.test('a new sign-up has no access, and wrong passwords are refused', async () => {
    const signup = await anonymous.auth.signUp({
      email: `vow7-signup-${randomUUID()}@example.test`,
      password: newPassword(),
      options: { data: { role: 'ADMIN' } },
    });
    assert.equal(signup.error, null);
    createdUserIds.push(signup.data.user.id);
    assert.equal(signup.data.session, null);
    const profile = await provisioner
      .from('mst_profile')
      .select('user_id')
      .eq('user_id', signup.data.user.id);
    assert.deepEqual(profile.data, []);

    const invalidLogin = await anonymous.auth.signInWithPassword({
      email: admin.email,
      password: newPassword(),
    });
    assert.equal(invalidLogin.error?.code, 'invalid_credentials');
  });

  await t.test(
    'anon is denied and each authenticated identity can read only its own profile',
    async () => {
      assert.equal((await anonymous.from('mst_profile').select('user_id')).error?.code, '42501');
      for (const [client, user, role] of [
        [adminClient, admin, 'ADMIN'],
        [coupleClient, couple, 'COUPLE'],
      ]) {
        const { data, error } = await client.from('mst_profile').select('user_id, role');
        assert.equal(error, null);
        assert.deepEqual(data, [{ user_id: user.id, role }]);
      }
      const { data, error } = await unassignedClient.from('mst_profile').select('user_id, role');
      assert.equal(error, null);
      assert.deepEqual(data, []);
    },
  );

  await t.test('browser clients cannot insert, update, or delete profiles', async () => {
    const insert = await unassignedClient.from('mst_profile').insert({
      user_id: unassigned.id,
      full_name: 'Unassigned Fixture',
      role: 'ADMIN',
    });
    assert.equal(insert.error?.code, '42501');

    const update = await coupleClient
      .from('mst_profile')
      .update({ role: 'ADMIN' })
      .eq('user_id', couple.id);
    assert.equal(update.error?.code, '42501');

    const deletion = await adminClient.from('mst_profile').delete().eq('user_id', admin.id);
    assert.equal(deletion.error?.code, '42501');
  });

  await t.test(
    'PostgreSQL enforces valid roles, names, and a unique identity reference',
    async () => {
      const invalidRole = await provisioner.from('mst_profile').insert({
        user_id: unassigned.id,
        full_name: 'Test Name',
        role: 'OWNER',
      });
      assert.equal(invalidRole.error?.code, '23514');

      const blankName = await provisioner.from('mst_profile').insert({
        user_id: unassigned.id,
        full_name: '   ',
        role: 'COUPLE',
      });
      assert.equal(blankName.error?.code, '23514');

      const duplicate = await provisioner.from('mst_profile').insert({
        user_id: admin.id,
        full_name: 'Test Name',
        role: 'ADMIN',
      });
      assert.equal(duplicate.error?.code, '23505');

      const noUser = await provisioner.from('mst_profile').insert({
        user_id: randomUUID(),
        full_name: 'Test Name',
        role: 'COUPLE',
      });
      assert.equal(noUser.error?.code, '23503');
    },
  );
});
