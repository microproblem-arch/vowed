import type {
  Checkout,
  PaymentOrder,
  PaymentOutcome,
  PaymentProvider,
  PaymentReport,
} from './provider.mts';

export const MOCK_FPX = 'mock_fpx';
const OUTCOMES: readonly unknown[] = ['pending', 'succeeded', 'failed', 'cancelled'];

function checkoutFor(order: PaymentOrder): Checkout {
  return { reference: `MOCK-FPX-${order.id}`, url: `/test-bank/${order.id}` };
}

/** A pretend FPX bank. It contacts nobody, moves no money and asks for no bank details. */
export const mockFpx: PaymentProvider = {
  openCheckout: (order) => Promise.resolve(checkoutFor(order)),
};

export function isOutcome(value: unknown): value is PaymentOutcome {
  return OUTCOMES.includes(value);
}

/** The report that the pretend bank sends after the tester chose an outcome on its page. */
export function simulateReport(order: PaymentOrder, outcome: PaymentOutcome): PaymentReport {
  return { reference: checkoutFor(order).reference, outcome, amountSen: order.amountSen };
}
