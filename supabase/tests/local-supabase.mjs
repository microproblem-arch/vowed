import { execFile } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';

export const localUrl = 'http://127.0.0.1:54321';
export const clientOptions = {
  auth: { autoRefreshToken: false, persistSession: false, detectSessionInUrl: false },
};

export async function readLocalKeys() {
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
    return { publishableKey: status.PUBLISHABLE_KEY, secretKey: status.SECRET_KEY };
  } catch {
    throw new Error(
      'Start the Vowed Supabase stack on 127.0.0.1:54321 before running these tests.',
    );
  }
}
