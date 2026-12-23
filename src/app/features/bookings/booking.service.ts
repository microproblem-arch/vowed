import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { type Package, type PackageRow, toPackage } from '../packages/package.service';
import type { PaymentStatus } from '../payments/own-booking.service';

export const BOOKING_PAGE_SIZE = 25;
const PAYMENT_LIMIT = 20;

/**
 * submitted: waiting for an Admin. approved: waiting for payment. booked: paid, so it is an event.
 * withdrawn: stopped by the couple.
 */
export type RequestStatus =
  'submitted' | 'approved' | 'booked' | 'declined' | 'cancelled' | 'withdrawn';

export interface WeddingDetails {
  eventName: string;
  /** A calendar date such as 2027-06-19. */
  eventDate: string;
  venueName: string;
  expectedAttendance: number;
}

/** The package as it was when it was chosen. Later package changes do not reach it. */
export interface AgreedPackage {
  priceSen: number;
  contents: Package;
}

export interface BookingRequest extends WeddingDetails {
  id: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerIsActive: boolean;
  status: RequestStatus;
  createdAt: string;
  /** The event it became. Null until it is paid. */
  eventId: string | null;
  /** Null when the couple left the choice to Dua Dara. */
  agreedPackage: AgreedPackage | null;
  /** Why an Admin declined or cancelled it. */
  closingReason: string | null;
  hasPaymentToReview: boolean;
}

export interface BookingRequestPage {
  requests: BookingRequest[];
  hasNextPage: boolean;
}

export interface BookingFilter {
  status?: RequestFilter;
  customerId?: string;
}

export interface Payment {
  amountSen: number;
  reference: string;
  paidOn: string;
  /** The cancelled event that this booking replaces, when its payment is used again. */
  replacedEventId: string | null;
}

/** open: submitted or approved. payment_review: a payment needs an Admin, whatever the booking's status. */
export type RequestFilter = RequestStatus | 'open' | 'payment_review';

/** One attempt to pay online. */
export interface PaymentAttempt {
  id: string;
  amountSen: number;
  status: PaymentStatus;
  isSimulated: boolean;
  reviewReason: string | null;
  updatedAt: string;
}

export type EventStatus = 'draft' | 'published' | 'completed' | 'cancelled';

/** A paid booking. */
export interface CustomerEvent {
  id: string;
  eventName: string;
  eventDate: string;
  packageName: string;
  status: EventStatus;
  retentionEndsOn: string;
  paidSen: number;
  /** Paid with the test bank, so it is not revenue. */
  isSimulated: boolean;
  replacesEventId: string | null;
}

export type BookingErrorKind =
  | 'invalid-input'
  | 'signed-out'
  | 'forbidden'
  | 'not-found'
  | 'customer-deactivated'
  | 'package-unavailable'
  | 'request-changed'
  | 'not-approved'
  | 'package-required'
  | 'payment-pending'
  | 'not-open'
  | 'nothing-to-change'
  | 'duplicate-request'
  | 'duplicate-booking'
  | 'payment-recorded'
  | 'replacement-required'
  | 'not-replaceable'
  | 'unavailable';

export type BookingResult<T> = { ok: true; value: T } | { ok: false; error: BookingErrorKind };

interface RequestRow {
  id: string;
  customer_id: string;
  customer_name: string;
  customer_email: string;
  customer_is_active: boolean;
  event_name: string;
  event_date: string;
  venue_name: string;
  expected_attendance: number;
  status: RequestStatus;
  created_at: string;
  event_id: string | null;
  quoted_price_sen: number | null;
  package_snapshot: PackageRow | null;
  closing_reason: string | null;
  has_payment_to_review: boolean;
}

interface EventRow {
  id: string;
  event_name: string;
  event_date: string;
  package_name: string;
  status: EventStatus;
  retention_ends_on: string;
  replaces_event_id: string | null;
  trn_event_purchase: { amount_sen: number; is_simulated: boolean }[];
}

/**
 * Calls the booking API documented in supabase/README.md. The database enforces Admin access, keeps the
 * agreed price and package, and refuses repeated requests, bookings and payments.
 */
@Injectable({ providedIn: 'root' })
export class BookingService {
  private readonly client = inject(SUPABASE_CLIENT);

  async listRequests(
    filter: BookingFilter,
    offset: number,
  ): Promise<BookingResult<BookingRequestPage>> {
    // The API returns no total count, so one extra row shows whether a next page exists.
    const result = await this.call<RequestRow[]>('list_booking_requests', {
      request_status: filter.status ?? null,
      target_customer_id: filter.customerId ?? null,
      page_limit: BOOKING_PAGE_SIZE + 1,
      page_offset: offset,
    });
    return result.ok
      ? {
          ok: true,
          value: {
            requests: result.value.slice(0, BOOKING_PAGE_SIZE).map(toRequest),
            hasNextPage: result.value.length > BOOKING_PAGE_SIZE,
          },
        }
      : result;
  }

  async getRequest(id: string): Promise<BookingResult<BookingRequest>> {
    const result = await this.call<RequestRow[]>('get_booking_request', { target_request_id: id });
    if (result.ok) {
      return { ok: true, value: toRequest(result.value[0]) };
    }
    // The ID is the only input, so a rejected ID (such as a malformed link) means no such request.
    return result.error === 'invalid-input' ? { ok: false, error: 'not-found' } : result;
  }

  /** Returns the ID of the new request, which waits for payment. */
  createRequest(
    customerId: string,
    packageId: string,
    details: WeddingDetails,
  ): Promise<BookingResult<string>> {
    return this.call('create_booking_request', {
      target_customer_id: customerId,
      target_package_id: packageId,
      ...detailParameters(details),
    });
  }

  /** The customer can pay after this. */
  approveRequest(id: string, reviewed: AgreedPackage): Promise<BookingResult<void>> {
    return this.call('approve_booking_request', {
      target_request_id: id,
      reviewed_package_id: reviewed.contents.id,
      reviewed_price_sen: reviewed.priceSen,
    });
  }

  /** Ends a payment that needs review, or that the bank never decided. It refunds nothing. */
  resolvePayment(paymentId: string, reason: string): Promise<BookingResult<void>> {
    return this.call('resolve_payment', { target_payment_id: paymentId, change_reason: reason });
  }

  correctDetails(id: string, details: WeddingDetails): Promise<BookingResult<void>> {
    return this.call('correct_booking_request', {
      target_request_id: id,
      ...detailParameters(details),
    });
  }

  /** The new package's current price replaces the agreed one. */
  changePackage(id: string, packageId: string): Promise<BookingResult<void>> {
    return this.call('correct_request_package', {
      target_request_id: id,
      new_package_id: packageId,
    });
  }

  /** decline: Dua Dara cannot take the booking. cancel: the customer no longer wants it. */
  closeRequest(
    id: string,
    action: 'decline' | 'cancel',
    reason: string,
  ): Promise<BookingResult<void>> {
    return this.call(`${action}_booking_request`, { target_request_id: id, change_reason: reason });
  }

  /** Turns a request into an event. Returns the ID of the event. */
  confirmPayment(
    request: BookingRequest,
    packageId: string,
    payment: Payment,
  ): Promise<BookingResult<string>> {
    return this.call('create_booking', {
      target_request_id: request.id,
      target_customer_id: request.customerId,
      target_package_id: packageId,
      ...detailParameters(request),
      paid_amount_sen: payment.amountSen,
      paid_reference: payment.reference,
      paid_on: payment.paidOn,
      replaced_event_id: payment.replacedEventId,
    });
  }

  /** Attempts to pay a booking online, newest first. */
  async listPayments(requestId: string): Promise<BookingResult<PaymentAttempt[]>> {
    const { data, error, status } = await this.client
      .from('trn_payment')
      .select('id, amount_sen, status, is_simulated, review_reason, updated_at')
      .eq('booking_request_id', requestId)
      .order('created_at', { ascending: false })
      .limit(PAYMENT_LIMIT);
    return error
      ? { ok: false, error: errorKind(error, status) }
      : {
          ok: true,
          value: data.map((row) => ({
            id: row.id,
            amountSen: row.amount_sen,
            status: row.status as PaymentStatus,
            isSimulated: row.is_simulated,
            reviewReason: row.review_reason,
            updatedAt: row.updated_at,
          })),
        };
  }

  async listCustomerEvents(customerId: string): Promise<BookingResult<CustomerEvent[]>> {
    const { data, error, status } = await this.client
      .from('mst_event')
      .select(
        'id, event_name, event_date, package_name, status, retention_ends_on, replaces_event_id, ' +
          'trn_event_purchase(amount_sen, is_simulated)',
      )
      .eq('customer_id', customerId)
      .order('event_date', { ascending: false })
      .overrideTypes<EventRow[], { merge: false }>();
    return error
      ? { ok: false, error: errorKind(error, status) }
      : { ok: true, value: data.map(toCustomerEvent) };
  }

  private async call<T>(name: string, parameters: object): Promise<BookingResult<T>> {
    const { data, error, status } = await this.client.rpc(name, parameters);
    return error ? { ok: false, error: errorKind(error, status) } : { ok: true, value: data as T };
  }
}

function detailParameters(details: WeddingDetails) {
  return {
    new_event_name: details.eventName,
    new_event_date: details.eventDate,
    new_venue_name: details.venueName,
    attendance: details.expectedAttendance,
  };
}

function toRequest(row: RequestRow): BookingRequest {
  return {
    id: row.id,
    customerId: row.customer_id,
    customerName: row.customer_name,
    customerEmail: row.customer_email,
    customerIsActive: row.customer_is_active,
    eventName: row.event_name,
    eventDate: row.event_date,
    venueName: row.venue_name,
    expectedAttendance: row.expected_attendance,
    status: row.status,
    createdAt: row.created_at,
    eventId: row.event_id,
    agreedPackage:
      row.package_snapshot && row.quoted_price_sen !== null
        ? { priceSen: row.quoted_price_sen, contents: toPackage(row.package_snapshot) }
        : null,
    closingReason: row.closing_reason,
    hasPaymentToReview: row.has_payment_to_review,
  };
}

function toCustomerEvent(row: EventRow): CustomerEvent {
  return {
    id: row.id,
    eventName: row.event_name,
    eventDate: row.event_date,
    packageName: row.package_name,
    status: row.status,
    retentionEndsOn: row.retention_ends_on,
    paidSen: row.trn_event_purchase.reduce((total, { amount_sen }) => total + amount_sen, 0),
    isSimulated: row.trn_event_purchase.some((purchase) => purchase.is_simulated),
    replacesEventId: row.replaces_event_id,
  };
}

const KIND_BY_DETAIL: Record<string, BookingErrorKind> = {
  CUSTOMER_NOT_FOUND: 'not-found',
  REQUEST_NOT_FOUND: 'not-found',
  CUSTOMER_DEACTIVATED: 'customer-deactivated',
  PACKAGE_UNAVAILABLE: 'package-unavailable',
  PACKAGE_NOT_REQUESTED: 'request-changed',
  REQUEST_CHANGED: 'request-changed',
  REQUEST_NOT_APPROVED: 'not-approved',
  PACKAGE_REQUIRED: 'package-required',
  PAYMENT_PENDING: 'payment-pending',
  PAYMENT_CLOSED: 'request-changed',
  REQUEST_NOT_OPEN: 'not-open',
  NOTHING_TO_CHANGE: 'nothing-to-change',
  DUPLICATE_BOOKING: 'duplicate-booking',
  PAYMENT_ALREADY_RECORDED: 'payment-recorded',
  REPLACEMENT_REQUIRED: 'replacement-required',
  EVENT_NOT_REPLACEABLE: 'not-replaceable',
};

/** Only one open request may exist for the same customer, event name and date. */
const UNIQUE_VIOLATION = '23505';

function errorKind(error: { code: string; details: string }, status: number): BookingErrorKind {
  if (error.code === UNIQUE_VIOLATION) {
    return 'duplicate-request';
  }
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
