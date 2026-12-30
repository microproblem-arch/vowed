import { InjectionToken } from '@angular/core';
import {
  createClient,
  type SupabaseClient,
  type SupabaseClientOptions,
} from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

export const SUPABASE_CLIENT = new InjectionToken<SupabaseClient>('Supabase client', {
  providedIn: 'root',
  factory: () => connectToSupabase(),
});

/**
 * Creates a client whose session lives only in memory, for invitations and codes by email. Other
 * tabs share the app client's stored session, so a login in another tab could otherwise redirect
 * the password change to a different account.
 */
export const CREATE_MEMORY_CLIENT = new InjectionToken<() => SupabaseClient>(
  'Supabase memory-only client factory',
  {
    providedIn: 'root',
    factory: () => () =>
      connectToSupabase({
        auth: {
          storageKey: 'vowed-activation',
          persistSession: false,
          autoRefreshToken: false,
        },
      }),
  },
);

/**
 * Creates a client that reads the app's stored session, to renew it as soon as the connection is
 * back. After a failed renewal the app client repeats that failure for a minute without asking Auth.
 * The app client takes over the renewed session by itself. Dispose of this client after one use.
 */
export const CREATE_RETRY_CLIENT = new InjectionToken<() => SupabaseClient>(
  'Supabase retry client factory',
  {
    providedIn: 'root',
    factory: () => () => connectToSupabase({ auth: { autoRefreshToken: false } }),
  },
);

function connectToSupabase(options?: SupabaseClientOptions<'public'>): SupabaseClient {
  const { url, publishableKey } = environment.supabase;
  const projectUrl = validateSupabaseConfig(url, publishableKey, environment.production);
  // By default, the library logs in with tokens from the address. Anyone could then send a link that logs
  // the visitor in to the sender's account. Vowed reads codes and invitations itself.
  const auth = { detectSessionInUrl: false, ...options?.auth };
  return createClient(projectUrl.href, publishableKey, { ...options, auth });
}

export function validateSupabaseConfig(
  url: string,
  publishableKey: string,
  hostedBuild: boolean,
): URL {
  if (!url.trim() || !publishableKey.trim()) {
    throw new Error(
      'Supabase is not configured. Set the project URL and publishable key for this Angular build.',
    );
  }

  const projectUrl = URL.parse(url);
  if (!projectUrl || (projectUrl.protocol !== 'http:' && projectUrl.protocol !== 'https:')) {
    throw new Error('Supabase requires a valid HTTP or HTTPS project URL.');
  }

  if (
    projectUrl.username ||
    projectUrl.password ||
    projectUrl.href.includes('?') ||
    projectUrl.href.includes('#')
  ) {
    throw new Error('Use a Supabase project URL without credentials, a query, or a fragment.');
  }

  const { hostname, protocol } = projectUrl;
  const isIpv4Loopback = /^127\.\d+\.\d+\.\d+$/.test(hostname);
  const isLoopback = isIpv4Loopback || ['localhost', 'localhost.', '[::1]'].includes(hostname);
  if (hostedBuild && (protocol !== 'https:' || isLoopback)) {
    throw new Error(
      'Use an HTTPS Supabase project URL for hosted builds with a non-loopback hostname.',
    );
  }
  if (!hostedBuild && !isLoopback) {
    throw new Error('Use a loopback Supabase project URL for local development.');
  }

  if (!publishableKey.startsWith('sb_publishable_')) {
    throw new Error('Supabase requires an sb_publishable_ key in the Angular environment.');
  }

  return projectUrl;
}
