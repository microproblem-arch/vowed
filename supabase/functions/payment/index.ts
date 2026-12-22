import type { SupabaseClient } from 'npm:@supabase/supabase-js@2.120.0';
import { failure, type Result } from '../_shared/result.mts';
import { serveSignedIn, type SignedInRequest } from '../_shared/signed-in-function.ts';
import { isOutcome, MOCK_FPX, mockFpx, simulateReport } from './mock-fpx.mts';
import type { PaymentProvider, PaymentReport } from './provider.mts';

// Starts online payments and records what the provider reports. The database decides which provider this
// project may use, takes the amount from the booking, and turns a successful payment into an event.

const PROVIDERS: Record<string, PaymentProvider> = { [MOCK_FPX]: mockFpx };

interface PaymentRow {
  id: string;
  provider: string;
  amount_sen: number;
  status: string;
  checkout_url: string | null;
}

/** An expected failure, with the stable code the app reads. */
class RequestError extends Error {
  constructor(readonly result: Result) {
    super(String(result.body.code));
  }
}

const paymentNotFound = failure(404, 'PAYMENT_NOT_FOUND', 'Payment not found.');

/** Calls a database function with the server key. Its business errors keep their HTTP status and code. */
async function callDatabase<T>(
  client: SupabaseClient,
  name: string,
  parameters: object,
): Promise<T> {
  const { data, error, status } = await client.rpc(name, parameters);
  if (!error) {
    return data as T;
  }
  if (error.code.startsWith('PT')) {
    throw new RequestError(failure(status, error.details, error.message));
  }
  // Class 22 is an invalid value, such as an ID that is not a UUID.
  if (error.code.startsWith('22')) {
    throw new RequestError(failure(400, 'INVALID_INPUT', 'The request is not valid.'));
  }
  throw new Error(`${name} failed with ${error.code}`);
}

async function start(request: SignedInRequest, requestId: unknown): Promise<Result> {
  // The customer comes from the verified session, and the database checks that the booking is theirs.
  const payment = await callDatabase<PaymentRow>(request.trusted, 'start_payment', {
    server_url: request.serverUrl,
    target_customer_id: request.userId,
    target_request_id: requestId,
  });
  let checkoutUrl = payment.checkout_url;
  if (!checkoutUrl) {
    const provider = PROVIDERS[payment.provider];
    if (!provider) {
      throw new Error(`No code for the payment provider ${payment.provider}`);
    }
    const checkout = await provider.openCheckout({ id: payment.id, amountSen: payment.amount_sen });
    checkoutUrl = await callDatabase<string>(request.trusted, 'save_payment_checkout', {
      target_payment_id: payment.id,
      reference: checkout.reference,
      url: checkout.url,
    });
  }
  return { status: 200, body: { payment_id: payment.id, checkout_url: checkoutUrl } };
}

/** The one way in for provider reports. A real provider's report must be verified before this call. */
function settle(
  request: SignedInRequest,
  provider: string,
  report: PaymentReport,
): Promise<string> {
  return callDatabase<string>(request.trusted, 'settle_payment', {
    server_url: request.serverUrl,
    provider_name: provider,
    reference: report.reference,
    outcome: report.outcome,
    paid_amount_sen: report.amountSen,
  });
}

/** Plays the bank: the tester chooses an outcome for their own simulated payment. */
async function simulate(
  request: SignedInRequest,
  paymentId: unknown,
  outcome: unknown,
): Promise<Result> {
  if (!isOutcome(outcome)) {
    return failure(400, 'INVALID_INPUT', 'The request is not valid.');
  }
  // Admins can read every payment, so the owner is checked too.
  const { data: payment, error } = await request.caller
    .from('trn_payment')
    .select('id, provider, amount_sen, status, checkout_url')
    .eq('id', paymentId)
    .eq('customer_id', request.userId)
    .eq('provider', MOCK_FPX)
    .maybeSingle<PaymentRow>();
  if (error && !error.code.startsWith('22')) {
    throw new Error(`Reading a payment failed with ${error.code}`);
  }
  if (!payment) {
    return paymentNotFound;
  }
  // A real bank would not take money for a payment that it already refused.
  if (payment.status === 'failed' || payment.status === 'cancelled') {
    return failure(409, 'PAYMENT_CLOSED', 'This payment has already ended.');
  }
  const order = { id: payment.id, amountSen: payment.amount_sen };
  const status = await settle(request, MOCK_FPX, simulateReport(order, outcome));
  return { status: 200, body: { status } };
}

serveSignedIn('Online payment is unavailable right now.', async (request) => {
  const input = (request.input ?? {}) as Record<string, unknown>;
  try {
    if (input.action === 'start' && typeof input.request_id === 'string') {
      return await start(request, input.request_id);
    }
    if (input.action === 'simulate' && typeof input.payment_id === 'string') {
      return await simulate(request, input.payment_id, input.outcome);
    }
    return failure(400, 'INVALID_INPUT', 'The request is not valid.');
  } catch (error) {
    if (error instanceof RequestError) {
      return error.result;
    }
    throw error;
  }
});
