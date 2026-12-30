export const environment = {
  production: false,
  supabase: {
    url: 'http://127.0.0.1:54321',
    publishableKey: 'sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH',
  },
  // Cloudflare's test key that always passes. It matches the test secret in supabase/config.jsonc.
  turnstileSiteKey: '1x00000000000000000000AA',
};
