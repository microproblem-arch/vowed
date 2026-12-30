import { readFile } from 'node:fs/promises';

// Stops a staging build that could not sign anyone in, or that would publish a secret key.
const file = 'src/environments/environment.staging.ts';
const source = await readFile(file, 'utf8');
const url = source.match(/url: '([^']*)'/)?.[1] ?? '';
const key = source.match(/publishableKey: '([^']*)'/)?.[1] ?? '';

if (!/^https:\/\/[a-z0-9]+\.supabase\.co$/.test(url) || !key.startsWith('sb_publishable_')) {
  console.error(`Set the staging project URL and its sb_publishable_ key in ${file}.`);
  process.exit(1);
}

const siteKey = source.match(/turnstileSiteKey: '([^']*)'/)?.[1];
if (siteKey === undefined || (siteKey && !/^0x[\w-]+$/.test(siteKey))) {
  console.error(
    `Set the Turnstile site key in ${file}, or leave it empty. Test keys do not protect it.`,
  );
  process.exit(1);
}
