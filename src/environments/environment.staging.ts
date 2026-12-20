// The hosted staging project, `vowed-staging`. Never use production values here.
// Copy both from Supabase: Project Settings > API Keys. Use the publishable key only, because
// everything in this file is public. `npm run build:staging` fails until both are set.
export const environment = {
  production: true,
  supabase: {
    url: '',
    publishableKey: '',
  },
};
