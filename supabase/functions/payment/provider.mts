/** What a provider needs to open its payment page. */
export interface PaymentOrder {
  id: string;
  amountSen: number;
}

export interface Checkout {
  /** The provider's own ID for this payment. */
  reference: string;
  /** Where the customer pays. A path stays inside the app. */
  url: string;
}

export type PaymentOutcome = 'pending' | 'succeeded' | 'failed' | 'cancelled';

/** What a provider reports about a payment. Only the server creates one, never the browser. */
export interface PaymentReport {
  reference: string;
  outcome: PaymentOutcome;
  amountSen: number;
}

/**
 * A payment gateway. A real one also needs a function that receives its notifications, verifies their
 * signature, and passes a PaymentReport to `settle` in index.ts.
 */
export interface PaymentProvider {
  openCheckout(order: PaymentOrder): Promise<Checkout>;
}
