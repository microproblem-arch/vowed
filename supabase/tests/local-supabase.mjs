import { execFile } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const localUrl = 'http://127.0.0.1:54321';
/** The local inbox. It receives every email that the local stack sends. */
export const mailpitUrl = 'http://127.0.0.1:54324';
/** The token of every Turnstile test key. A real secret refuses it. */
export const testCaptchaToken = 'XXXX.DUMMY.TOKEN.XXXX';
const PROTECTED_AUTH_PATHS = ['/signup', '/token', '/otp', '/recover', '/resend'];

/** Sends a passed security check with every request that needs one, as the pages do. */
function fetchWithSecurityCheck(input, init) {
  const { pathname } = new URL(input.url ?? input);
  if (!PROTECTED_AUTH_PATHS.some((path) => pathname === `/auth/v1${path}`) || !init?.body) {
    return fetch(input, init);
  }
  const body = JSON.parse(init.body);
  const security = { captcha_token: testCaptchaToken, ...body.gotrue_meta_security };
  return fetch(input, {
    ...init,
    body: JSON.stringify({ ...body, gotrue_meta_security: security }),
  });
}

export const clientOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
  global: { fetch: fetchWithSecurityCheck },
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

/** Waits for an email other than the ones already seen, and returns its message ID. */
export async function findEmail(address, seen = []) {
  for (let attempt = 0; attempt < 25; attempt++) {
    const response = await fetch(
      `${mailpitUrl}/api/v1/search?query=${encodeURIComponent(`to:${address}`)}`,
    );
    const { messages } = await response.json();
    const email = messages?.find(
      ({ ID, To }) => !seen.includes(ID) && To.some(({ Address }) => Address === address),
    );
    if (email) {
      return email.ID;
    }
    await sleep(200);
  }
  throw new Error('Mailpit did not receive the expected email');
}
