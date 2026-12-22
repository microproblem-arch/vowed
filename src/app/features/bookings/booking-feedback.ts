import type { StatusKind } from '../../shared/ui/status-chip.component';
import type { PaymentStatus } from '../payments/own-booking.service';
import type { BookingErrorKind, CustomerEvent, RequestStatus } from './booking.service';

export const BOOKING_ERROR_MESSAGES: Record<BookingErrorKind, string> = {
  'invalid-input': 'The details were not accepted. Check them and try again.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found': 'This booking or customer could not be found. Check the link.',
  'customer-deactivated':
    'This customer is deactivated and cannot get a booking. Reactivate the account first.',
  'package-unavailable': 'This package is no longer sold. Choose another one.',
  'request-changed': 'This booking was changed meanwhile. Reload the page and check it again.',
  'not-approved': 'Approve this booking before confirming a payment.',
  'package-required': 'Choose a package before approving this booking.',
  'payment-pending':
    'The bank is still processing an online payment for this booking. Wait for it, or resolve it under Online payments.',
  'not-open':
    'This booking is no longer waiting for payment. Reload the page to see its current status.',
  'nothing-to-change': 'Nothing was changed.',
  'duplicate-request':
    'This customer already has an open booking with the same event name and date.',
  'duplicate-booking': 'This payment was already recorded for the same event.',
  'payment-recorded':
    'This payment reference is already recorded for another booking. Check it with the customer.',
  'replacement-required':
    'This payment belongs to a cancelled event. Choose the event that this booking replaces.',
  'not-replaceable': 'That event cannot be replaced. It may already have a new booking.',
  // Trying again is safe, because the database refuses a second copy.
  unavailable: 'No answer was received. Reload the page to see what was saved, then try again.',
};

export const REQUEST_STATUS: Record<RequestStatus, { kind: StatusKind; label: string }> = {
  submitted: { kind: 'draft', label: 'Needs review' },
  approved: { kind: 'locked', label: 'Awaiting payment' },
  booked: { kind: 'active', label: 'Booked' },
  declined: { kind: 'full', label: 'Declined' },
  cancelled: { kind: 'inactive', label: 'Cancelled' },
  withdrawn: { kind: 'hidden', label: 'Withdrawn' },
};

export const PAYMENT_STATUS: Record<PaymentStatus, { kind: StatusKind; label: string }> = {
  started: { kind: 'hidden', label: 'At the bank' },
  pending: { kind: 'draft', label: 'Processing' },
  succeeded: { kind: 'active', label: 'Paid' },
  failed: { kind: 'full', label: 'Failed' },
  cancelled: { kind: 'inactive', label: 'Cancelled' },
  review: { kind: 'running-low', label: 'Needs review' },
  resolved: { kind: 'completed', label: 'Resolved' },
};

/** Why a payment that the bank reported did not become an event. */
export function reviewReason(code: string): string {
  switch (code) {
    case 'AMOUNT_MISMATCH':
      return 'The bank reported another amount than the agreed price.';
    case 'PAYMENT_CLOSED':
      return 'The bank reported a payment after it was closed, so the booking may be paid twice.';
    case 'CUSTOMER_DEACTIVATED':
      return 'The customer was deactivated before the payment arrived.';
    default:
      return `The booking could not be confirmed (${code}).`;
  }
}

/** Nothing marks an event as completed yet, so its retention date decides whether it has ended. */
export function eventStatus(
  event: Pick<CustomerEvent, 'status' | 'retentionEndsOn'>,
  today: string,
): { kind: StatusKind; label: string } {
  if (event.status === 'cancelled') {
    return { kind: 'inactive', label: 'Cancelled' };
  }
  if (event.status === 'completed' || event.retentionEndsOn < today) {
    return { kind: 'completed', label: 'Ended' };
  }
  return event.status === 'published'
    ? { kind: 'live', label: 'Published' }
    : { kind: 'draft', label: 'Not published' };
}

/** Customers and packages load next to bookings, and their errors overlap only in these kinds. */
export function loadError(kind: string): BookingErrorKind {
  return kind === 'not-found' || kind === 'signed-out' || kind === 'forbidden'
    ? kind
    : 'unavailable';
}
