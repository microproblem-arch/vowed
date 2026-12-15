import { createClient } from 'npm:@supabase/supabase-js@2.120.0';
import { type CustomerInput, failure, provisionCustomer } from './provision-customer.mts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, apikey, content-type, x-client-info',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const clientOptions = { auth: { autoRefreshToken: false, persistSession: false } };

function json({ body, status }: ReturnType<typeof failure>): Response {
  return Response.json(body, { status, headers: corsHeaders });
}

function readCustomer(input: unknown): CustomerInput | null {
  if (typeof input !== 'object' || input === null || Array.isArray(input)) {
    return null;
  }
  const fields = input as Record<string, unknown>;
  if (
    Object.keys(fields).length !== 2 ||
    typeof fields.email !== 'string' ||
    typeof fields.full_name !== 'string'
  ) {
    return null;
  }

  const email = fields.email.trim().toLowerCase();
  const fullName = fields.full_name.trim();
  if (
    email.length > 254 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
    !fullName ||
    Array.from(fullName).length > 120 ||
    fullName.includes('\0')
  ) {
    return null;
  }
  return { email, fullName };
}

Deno.serve(async (request) => {
  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: corsHeaders });
  }
  if (request.method !== 'POST') {
    const response = json(failure(405, 'METHOD_NOT_ALLOWED', 'Use POST to create a customer.'));
    response.headers.set('Allow', 'POST, OPTIONS');
    return response;
  }

  const authorization = request.headers.get('authorization');
  const token = authorization?.match(/^Bearer (\S+)$/i)?.[1];
  if (!token) {
    return json(failure(401, 'UNAUTHENTICATED', 'Sign in to continue.'));
  }

  try {
    const url = Deno.env.get('SUPABASE_URL');
    const publishableKey = JSON.parse(Deno.env.get('SUPABASE_PUBLISHABLE_KEYS') ?? '{}').default;
    if (!url || !publishableKey) {
      return json(failure(500, 'SERVER_ERROR', 'Customer provisioning is unavailable.'));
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

    const { error: roleError } = await caller.rpc('require_customer_admin');
    if (roleError?.code === '42501') {
      return json(failure(403, 'FORBIDDEN', 'Administrator access is required.'));
    }
    if (roleError) {
      return json(failure(500, 'SERVER_ERROR', 'Unable to verify administrator access.'));
    }

    const customer = readCustomer(await request.json().catch(() => null));
    if (!customer) {
      return json(
        failure(
          400,
          'INVALID_CUSTOMER',
          'Provide a valid email and a full name of 1 to 120 characters.',
        ),
      );
    }

    const secretKey = JSON.parse(Deno.env.get('SUPABASE_SECRET_KEYS') ?? '{}').default;
    if (!secretKey) {
      return json(failure(500, 'SERVER_ERROR', 'Customer provisioning is unavailable.'));
    }
    return json(
      await provisionCustomer(
        createClient(url, secretKey, clientOptions),
        customer,
        crypto.randomUUID(),
      ),
    );
  } catch {
    return json(failure(500, 'SERVER_ERROR', 'Customer provisioning is unavailable.'));
  }
});
