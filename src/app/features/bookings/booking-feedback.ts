import { EVENT_STAGE } from '../events/event-feedback';
import type { StatusKind } from '../../shared/ui/status-chip.component';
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
  'price-changed': 'A price has changed. Check the new total, then save again.',
  'addon-unavailable': 'An add-on is no longer sold. Check the add-ons, then save again.',
  'quantity-exceeded':
    'The largest quantity of an add-on has changed. Check the add-ons, then save again.',
  'option-conflict': 'Choose one option of each service.',
  'customer-not-informed': 'Tell the customer about the changes, then tick the box to confirm it.',
  'amount-mismatch':
    'The amount must equal the booking total, and the total may have changed. Reload the page to check it.',
  'not-open':
    'This booking is no longer waiting for payment. Reload the page to see its current status.',
  'nothing-to-change': 'Nothing was changed.',
  'duplicate-request':
    'This customer already has an open booking with the same event name and date.',
  'payment-recorded':
    'This payment reference is already recorded for another booking. A payment cannot be used again, also when its event was cancelled. Check it with the customer.',
  'booking-reference-given':
    'This is a Vowed booking reference. Enter the reference from the bank or the receipt.',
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

/** Nothing marks an event as completed yet, so its retention date decides whether it has ended. */
export function eventStatus(
  event: Pick<CustomerEvent, 'status' | 'retentionEndsOn'>,
  today: string,
): { kind: StatusKind; label: string } {
  if (event.status === 'cancelled') {
    return EVENT_STAGE.cancelled;
  }
  if (event.status === 'completed' || event.retentionEndsOn < today) {
    return EVENT_STAGE.ended;
  }
  return EVENT_STAGE[event.status];
}

/** Customers and packages load next to bookings, and their errors overlap only in these kinds. */
export function loadError(kind: string): BookingErrorKind {
  return kind === 'not-found' || kind === 'signed-out' || kind === 'forbidden'
    ? kind
    : 'unavailable';
}
