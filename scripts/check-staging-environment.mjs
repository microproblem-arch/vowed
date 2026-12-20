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
