import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { failure, type Result } from './result.mts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const clientOptions = { auth: { autoRefreshToken: false, persistSession: false } };

export interface SignedInRequest {
  /** The JSON body, or null when it is not valid JSON. */
  input: unknown;
  userId: string;
  /** This project's address, as the server sees it. */
  serverUrl: string;
  /** Acts as the signed-in user, so the database applies their access rules. */
  caller: SupabaseClient;
  /** Acts with the server key and bypasses access rules. */
  trusted: SupabaseClient;
}

function json({ body, status }: Result): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

/**
 * Serves POST requests of users whom Supabase Auth recognises, and refuses everyone else before the handler
 * runs. The handler still has to check what the user may do.
 */
export function serveSignedIn(
  unavailableMessage: string,
  handle: (request: SignedInRequest) => Promise<Result>,
): void {
  const unavailable = failure(500, 'SERVER_ERROR', unavailableMessage);

  Deno.serve(async (request) => {
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders });
    }
    if (request.method !== 'POST') {
      const response = json(failure(405, 'METHOD_NOT_ALLOWED', 'Use POST.'));
      response.headers.set('Allow', 'POST, OPTIONS');
      return response;
    }
    try {
      const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
      if (!token) {
        return json(failure(401, 'UNAUTHENTICATED', 'Sign in to continue.'));
      }

      const url = Deno.env.get('SUPABASE_URL');
      const publishableKey = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default;
      const secretKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
      if (!url || !publishableKey || !secretKey) {
        return json(unavailable);
      }

      const caller = createClient(url, publishableKey, {
        ...clientOptions,
        global: { headers: { Authorization: `Bearer ${token}` } },
      });
      const { data, error } = await caller.auth.getUser(token);
      if (error && (!error.status || error.status >= 500)) {
        return json(failure(502, 'AUTH_UNAVAILABLE', 'Unable to verify the current session.'));
      }
      if (error || !data.user) {
        return json(failure(401, 'UNAUTHENTICATED', 'Sign in to continue.'));
      }

      return json(
        await handle({
          input: await request.json().catch(() => null),
          userId: data.user.id,
          serverUrl: url,
          caller,
          trusted: createClient(url, secretKey, clientOptions),
        }),
      );
    } catch (error) {
      // The messages name the failed step only, never a token or personal data.
      console.error(error instanceof Error ? error.message : 'Unknown error');
      return json(unavailable);
    }
  });
}
