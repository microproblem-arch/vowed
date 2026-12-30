export const environment = {
  production: true,
  supabase: {
    url: '',
    publishableKey: '',
  },
  // The public Turnstile site key. Empty shows no security check, so set it before Auth requires one.
  turnstileSiteKey: '',
};
