import { formatRm } from '../../core/models/booking.model';
import type { StatusKind } from '../../shared/ui/status-chip.component';
import type { EventErrorKind, EventStage, FieldChange } from './event.service';

export const EVENT_STAGE: Record<EventStage, { kind: StatusKind; label: string }> = {
  draft: { kind: 'draft', label: 'Not published' },
  published: { kind: 'live', label: 'Published' },
  ended: { kind: 'completed', label: 'Ended' },
  cancelled: { kind: 'inactive', label: 'Cancelled' },
};

export const EVENT_ERROR_MESSAGES: Record<EventErrorKind, string> = {
  'invalid-input': 'The details were not accepted. Check them and try again.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found': 'This event could not be found. Check the link.',
  closed: 'This event was cancelled or completed, so it cannot be changed. Reload the page.',
  'customer-deactivated':
    'This customer is deactivated and cannot pay for an upgrade. Reactivate the account first.',
  'cannot-reduce': 'An event can only be extended. Reload the page to see its current values.',
  'nothing-to-change': 'Nothing was changed.',
  'nothing-to-upgrade': 'This package adds nothing to the event, so no payment was recorded.',
  'package-unavailable': 'This package is no longer sold. Choose another one.',
  'payment-recorded':
    'This payment reference is already recorded. Check it with the customer. For one transfer that pays for two things, add a part number such as (2/2).',
  'booking-reference-given':
    'This is a Vowed booking reference. Enter the reference from the bank or the receipt.',
  // Trying again is safe, because the database refuses a second copy.
  unavailable: 'No answer was received. Reload the page to see what was saved, then try again.',
};

const ACTION_LABELS: Record<string, string> = {
  request_created: 'Booking recorded',
  request_approved: 'Booking approved',
  request_reapproved: 'Booking approved again',
  request_declined: 'Booking declined',
  request_cancelled: 'Booking cancelled',
  request_corrected: 'Booking details corrected',
  request_package_corrected: 'Booking package changed',
  request_addons_corrected: 'Booking add-ons changed',
  payment_corrected: 'Payment details corrected',
  payment_resolved: 'Online payment resolved',
  event_booked: 'Payment confirmed, event created',
  event_corrected: 'Wedding details corrected',
  event_upgraded: 'Package upgraded',
  event_extended: 'Extended for free',
  event_date_changed: 'Wedding date moved',
  event_published: 'Published by the couple',
  event_cancelled: 'Event cancelled',
};

const FIELD_LABELS: Record<string, string> = {
  event_name: 'Event name',
  event_date: 'Wedding date',
  venue_name: 'Venue',
  expected_attendance: 'Expected attendance',
  package_name: 'Package',
  printed_invitations: 'Printed invitations',
  total_sen: 'Total',
  upload_days: 'Upload days',
  retention_days: 'Album days',
  storage_gb: 'Storage (GB)',
  uploads_end_on: 'Uploads end',
  retention_ends_on: 'Album kept until',
  contact_phone: 'WhatsApp number',
  addons: 'Add-ons',
  payment_reference: 'Payment reference',
  purchased_on: 'Paid on',
};

export const actionLabel = (action: string): string => ACTION_LABELS[action] ?? action;
export const fieldLabel = (field: string): string => FIELD_LABELS[field] ?? field;
export const fieldValue = (field: string, value: FieldChange['before']): string =>
  field === 'total_sen' && value !== null ? formatRm(Number(value)) : String(value ?? '–');
