import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { failure, type Result } from './result.mts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const clientOptions = { auth: { autoRefreshToken: false, persistSession: false } };

interface AdminRequest {
  /** The JSON body, or null when it is not valid JSON. */
  input: unknown;
  /** Acts as the signed-in Admin, so the database checks their role. */
  caller: SupabaseClient;
  /** Acts with the server key and bypasses access rules. */
  trusted: SupabaseClient;
}

function json({ body, status }: Result): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

/** Serves POST requests from signed-in Admins and refuses everyone else before the handler runs. */
export function serveAdmins(handle: (request: AdminRequest) => Promise<Result>): void {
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
      return json(await handleAsAdmin(request, handle));
    } catch {
      return json(failure(500, 'SERVER_ERROR', 'Customer management is unavailable.'));
    }
  });
}

async function handleAsAdmin(
  request: Request,
  handle: (request: AdminRequest) => Promise<Result>,
): Promise<Result> {
  const token = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) {
    return failure(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  }

  const url = Deno.env.get('SUPABASE_URL');
  const publishableKey = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default;
  const secretKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
  if (!url || !publishableKey || !secretKey) {
    return failure(500, 'SERVER_ERROR', 'Customer management is unavailable.');
  }

  const caller = createClient(url, publishableKey, {
    ...clientOptions,
    global: { headers: { Authorization: `Bearer ${token}` } },
  });
  const { data, error } = await caller.auth.getUser(token);
  if (error && (!error.status || error.status >= 500)) {
    return failure(502, 'AUTH_UNAVAILABLE', 'Unable to verify the current session.');
  }
  if (error || !data.user) {
    return failure(401, 'UNAUTHENTICATED', 'Sign in to continue.');
  }

  const { error: roleError } = await caller.rpc('require_customer_admin');
  if (roleError?.code === '42501') {
    return failure(403, 'FORBIDDEN', 'Administrator access is required.');
  }
  if (roleError) {
    return failure(500, 'SERVER_ERROR', 'Unable to verify administrator access.');
  }

  return handle({
    input: await request.json().catch(() => null),
    caller,
    trusted: createClient(url, secretKey, clientOptions),
  });
}
