import { InjectionToken } from '@angular/core';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';

export const SUPABASE_CLIENT = new InjectionToken<SupabaseClient>('Supabase client', {
  providedIn: 'root',
  factory: () => {
    const { url, publishableKey } = environment.supabase;
    const projectUrl = validateSupabaseConfig(url, publishableKey, environment.production);
    return createClient(projectUrl.href, publishableKey);
  },
});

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
