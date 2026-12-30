// The client demo build. It never connects to Supabase: sign-in and customer data are simulated
// by the providers in core/demo/demo-providers.demo.ts.
export const environment = {
  production: true,
  supabase: {
    url: '',
    publishableKey: '',
  },
  turnstileSiteKey: '',
};
