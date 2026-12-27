import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { Payment } from '../bookings/booking.service';
import type { PackageFeature } from '../packages/package.service';

export const EVENT_PAGE_SIZE = 25;

/** ended: the album's retention deadline has passed. */
export type EventStage = 'draft' | 'published' | 'ended' | 'cancelled';

/** current: draft or published. */
export type EventFilter = EventStage | 'current';

/** A paid event, as an Admin sees it. Dates are calendar dates in Malaysia. */
export interface AdminEvent {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerIsActive: boolean;
  bookingRequestId: string | null;
  replacesEventId: string | null;
  replacedByEventId: string | null;
  /** The last part of the invitation link. Null until the event is published. */
  slug: string | null;
  eventName: string;
  eventDate: string;
  startTime: string | null;
  venueName: string | null;
  expectedAttendance: number;
  brideName: string | null;
  groomName: string | null;
  packageName: string;
  /** Printed cards that were agreed. 0 for none. */
  printedInvitations: number;
  /** Days after the event date. */
  uploadDays: number;
  retentionDays: number;
  features: readonly PackageFeature[];
  uploadsEndOn: string;
  retentionEndsOn: string;
  /** The earliest deadlines of a published event that was moved. */
  keptUploadsEndOn: string | null;
  keptRetentionEndsOn: string | null;
  stage: EventStage;
  /** The limit for all photos of the event together. */
  storageGb: number;
  /** Admin only. Never show it to couples or guests. */
  internalNote: string;
}

export interface EventPage {
  events: AdminEvent[];
  hasNextPage: boolean;
}

export interface EventPurchase {
  id: string;
  kind: 'package' | 'upgrade';
  packageName: string;
  amountSen: number;
  reference: string;
  purchasedOn: string;
  isOnline: boolean;
  /** Paid with the test bank that Vowed had before launch, so it is not revenue. */
  isSimulated: boolean;
}

export interface FieldChange {
  field: string;
  before: string | number | null;
  after: string | number | null;
}

export interface HistoryEntry {
  id: number;
  action: string;
  actorName: string;
  reason: string | null;
  changes: FieldChange[];
  createdAt: string;
  /** The Admin confirmed here that the customer knows about the changed booking. */
  customerInformed: boolean;
}

export interface EventDetails {
  eventName: string;
  venueName: string;
  expectedAttendance: number;
}

/** New totals, not additions. */
export interface Extension {
  uploadDays: number;
  retentionDays: number;
  storageGb: number;
}

export type EventErrorKind =
  | 'invalid-input'
  | 'signed-out'
  | 'forbidden'
  | 'not-found'
  | 'closed'
  | 'customer-deactivated'
  | 'cannot-reduce'
  | 'nothing-to-change'
  | 'nothing-to-upgrade'
  | 'package-unavailable'
  | 'payment-recorded'
  | 'booking-reference-given'
  | 'unavailable';

export type EventResult<T> = { ok: true; value: T } | { ok: false; error: EventErrorKind };

interface EventRow {
  id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_is_active: boolean;
  booking_request_id: string | null;
  replaces_event_id: string | null;
  replaced_by_event_id: string | null;
  slug: string | null;
  event_name: string;
  event_date: string;
  start_time: string | null;
  venue_name: string | null;
  expected_attendance: number;
  bride_name: string | null;
  groom_name: string | null;
  package_name: string;
  upload_days: number;
  retention_days: number;
  features: PackageFeature[];
  uploads_end_on: string;
  retention_ends_on: string;
  kept_uploads_end_on: string | null;
  kept_retention_ends_on: string | null;
  stage: EventStage;
  allocation_gb: number;
  printed_invitations: number;
  internal_note: string;
}

export interface HistoryRow {
  id: number;
  action: string;
  actor_name: string;
  reason: string | null;
  changes: FieldChange[] | null;
  created_at: string;
  customer_informed: boolean;
}

export function toHistoryEntry(row: HistoryRow): HistoryEntry {
  return {
    id: row.id,
    action: row.action,
    actorName: row.actor_name,
    reason: row.reason,
    changes: row.changes ?? [],
    createdAt: row.created_at,
    customerInformed: row.customer_informed,
  };
}

/**
 * Calls the event API documented in supabase/README.md. The database enforces Admin access and the business
 * rules, and records every change in the history.
 */
@Injectable({ providedIn: 'root' })
export class EventService {
  private readonly client = inject(SUPABASE_CLIENT);

  /** The weddings closest to today come first. */
  async listEvents(filter: EventFilter | null, offset: number): Promise<EventResult<EventPage>> {
    // The API returns no total count, so one extra row shows whether a next page exists.
    const result = await this.call<EventRow[]>('list_events', {
      event_stage: filter,
      page_limit: EVENT_PAGE_SIZE + 1,
      page_offset: offset,
    });
    return result.ok
      ? {
          ok: true,
          value: {
            events: result.value.slice(0, EVENT_PAGE_SIZE).map(toEvent),
            hasNextPage: result.value.length > EVENT_PAGE_SIZE,
          },
        }
      : result;
  }

  async getEvent(id: string): Promise<EventResult<AdminEvent>> {
    const result = await this.call<EventRow[]>('get_event', { target_event_id: id });
    if (result.ok) {
      return { ok: true, value: toEvent(result.value[0]) };
    }
    // The ID is the only input, so a rejected ID (such as a malformed link) means no such event.
    return result.error === 'invalid-input' ? { ok: false, error: 'not-found' } : result;
  }

  async listPurchases(id: string): Promise<EventResult<EventPurchase[]>> {
    const { data, error, status } = await this.client
      .from('trn_event_purchase')
      .select(
        'id, kind, package_name, amount_sen, payment_reference, purchased_on, payment_id, is_simulated',
      )
      .eq('event_id', id)
      .order('created_at');
    return error
      ? { ok: false, error: errorKind(error, status) }
      : {
          ok: true,
          value: data.map((row) => ({
            id: row.id,
            kind: row.kind as EventPurchase['kind'],
            packageName: row.package_name,
            amountSen: row.amount_sen,
            reference: row.payment_reference,
            purchasedOn: row.purchased_on,
            isOnline: row.payment_id !== null,
            isSimulated: row.is_simulated,
          })),
        };
  }

  /** The newest entries about the event and the booking it came from. */
  async listHistory(id: string): Promise<EventResult<HistoryEntry[]>> {
    const result = await this.call<HistoryRow[]>('list_event_history', { target_event_id: id });
    return result.ok ? { ok: true, value: result.value.map(toHistoryEntry) } : result;
  }

  correctDetails(id: string, details: EventDetails): Promise<EventResult<void>> {
    return this.call('correct_event_details', {
      target_event_id: id,
      new_event_name: details.eventName,
      new_venue_name: details.venueName,
      attendance: details.expectedAttendance,
    });
  }

  /** A published event keeps its deadlines when it moves earlier, unless shorter ones are allowed. */
  moveDate(
    id: string,
    eventDate: string,
    reason: string,
    allowShorterDeadlines: boolean,
  ): Promise<EventResult<void>> {
    return this.call('update_event_date', {
      target_event_id: id,
      new_event_date: eventDate,
      change_reason: reason,
      allow_shorter_deadlines: allowShorterDeadlines,
    });
  }

  /** Gives more time or storage without a payment. */
  extend(id: string, extension: Extension, reason: string): Promise<EventResult<void>> {
    return this.call('extend_event', {
      target_event_id: id,
      change_reason: reason,
      new_upload_days: extension.uploadDays,
      new_retention_days: extension.retentionDays,
      new_storage_gb: extension.storageGb,
    });
  }

  /** Records a paid upgrade. It never reduces what the event has. */
  upgrade(
    id: string,
    packageId: string,
    payment: Pick<Payment, 'amountSen' | 'reference' | 'paidOn'>,
  ): Promise<EventResult<void>> {
    return this.call('upgrade_event', {
      target_event_id: id,
      target_package_id: packageId,
      paid_amount_sen: payment.amountSen,
      paid_reference: payment.reference,
      paid_on: payment.paidOn,
    });
  }

  /** Corrects a typing mistake. The amount always equals what was agreed, so it cannot change. */
  correctPayment(
    purchaseId: string,
    payment: Pick<Payment, 'reference' | 'paidOn'>,
    reason: string,
  ): Promise<EventResult<void>> {
    return this.call('correct_payment', {
      target_purchase_id: purchaseId,
      new_reference: payment.reference,
      new_paid_on: payment.paidOn,
      change_reason: reason,
    });
  }

  /** Cannot be undone, and does not refund the payment. */
  cancel(id: string, reason: string): Promise<EventResult<void>> {
    return this.call('cancel_event', { target_event_id: id, change_reason: reason });
  }

  async saveNote(id: string, note: string): Promise<EventResult<void>> {
    const { error, status } = await this.client
      .from('cfg_event_storage')
      .update({ internal_note: note })
      .eq('event_id', id);
    return error ? { ok: false, error: errorKind(error, status) } : { ok: true, value: undefined };
  }

  private async call<T>(name: string, parameters: object): Promise<EventResult<T>> {
    const { data, error, status } = await this.client.rpc(name, parameters);
    return error ? { ok: false, error: errorKind(error, status) } : { ok: true, value: data as T };
  }
}

function toEvent(row: EventRow): AdminEvent {
  return {
    id: row.id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerIsActive: row.customer_is_active,
    bookingRequestId: row.booking_request_id,
    replacesEventId: row.replaces_event_id,
    replacedByEventId: row.replaced_by_event_id,
    slug: row.slug,
    eventName: row.event_name,
    eventDate: row.event_date,
    startTime: row.start_time,
    venueName: row.venue_name,
    expectedAttendance: row.expected_attendance,
    brideName: row.bride_name,
    groomName: row.groom_name,
    packageName: row.package_name,
    printedInvitations: row.printed_invitations,
    uploadDays: row.upload_days,
    retentionDays: row.retention_days,
    features: row.features,
    uploadsEndOn: row.uploads_end_on,
    retentionEndsOn: row.retention_ends_on,
    keptUploadsEndOn: row.kept_uploads_end_on,
    keptRetentionEndsOn: row.kept_retention_ends_on,
    stage: row.stage,
    storageGb: row.allocation_gb,
    internalNote: row.internal_note,
  };
}

const KIND_BY_DETAIL: Record<string, EventErrorKind> = {
  EVENT_NOT_FOUND: 'not-found',
  PAYMENT_NOT_FOUND: 'not-found',
  EVENT_COMPLETED: 'closed',
  EVENT_CANCELLED: 'closed',
  CUSTOMER_DEACTIVATED: 'customer-deactivated',
  CANNOT_REDUCE: 'cannot-reduce',
  NOTHING_TO_CHANGE: 'nothing-to-change',
  NOTHING_TO_UPGRADE: 'nothing-to-upgrade',
  PACKAGE_UNAVAILABLE: 'package-unavailable',
  PAYMENT_ALREADY_RECORDED: 'payment-recorded',
  BOOKING_REFERENCE_GIVEN: 'booking-reference-given',
};

function errorKind(error: { details: string }, status: number): EventErrorKind {
  switch (status) {
    case 400:
      return 'invalid-input';
    case 401:
      return 'signed-out';
    case 403:
      return 'forbidden';
    default:
      return KIND_BY_DETAIL[error.details] ?? 'unavailable';
  }
}
