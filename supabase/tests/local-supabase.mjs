import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const localUrl = 'http://127.0.0.1:54321';
export const clientOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
};

/** A random password that meets the Auth rules. Random characters alone sometimes have no number. */
export const newPassword = () => `${randomBytes(24).toString('base64url')}a1`;

async function runCli(...args) {
  const cli = fileURLToPath(
    new URL('../../node_modules/supabase/dist/supabase.js', import.meta.url),
  );
  const { stdout } = await promisify(execFile)(process.execPath, [cli, ...args]);
  return stdout;
}

/** Runs a query as the local database owner, for data the API deliberately does not expose. */
export async function queryLocalDatabase(sql) {
  return JSON.parse(await runCli('db', 'query', sql, '--agent', 'no', '--output', 'json'));
}

/** Runs several statements as the local database owner. Either all of them succeed or none do. */
export async function changeLocalDatabase(statements) {
  await runCli('db', 'query', `do $$ begin ${statements.join('; ')}; end $$`, '--agent', 'no');
}

export async function readLocalKeys() {
  try {
    const status = JSON.parse(await runCli('status', '--output', 'json'));
    if (
      status.API_URL !== localUrl ||
      !status.PUBLISHABLE_KEY?.startsWith('sb_publishable_') ||
      !status.SECRET_KEY?.startsWith('sb_secret_')
    ) {
      throw new Error('Invalid local status');
    }
    return { publishableKey: status.PUBLISHABLE_KEY, secretKey: status.SECRET_KEY };
  } catch {
    throw new Error(
      'Start the Vowed Supabase stack on 127.0.0.1:54321 before running these tests.',
    );
  }
}
