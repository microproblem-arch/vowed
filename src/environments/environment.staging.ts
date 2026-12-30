// The hosted staging project, `vowed-staging`. Never use production values here.
// Copy both from Supabase: Project Settings > API Keys. Use the publishable key only, because
// everything in this file is public. `npm run build:staging` checks both.
export const environment = {
  production: true,
  supabase: {
    url: 'https://ncrykbpjsjkurmjbkcuk.supabase.co',
    publishableKey: 'sb_publishable_BWtYuiBm64DxWEjQoGS-Tw_2a5j2SQ5',
  },
  // The public Turnstile site key of staging, for vowed-staging.pages.dev only. Publish it before
  // the check is switched on in Supabase. The secret key belongs only in the Supabase dashboard.
  turnstileSiteKey: '0x4AAAAAAHJV0AadRl4_2YkL',
};
