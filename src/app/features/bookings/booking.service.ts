import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { AddonLine } from '../addons/addon-validation';
import { type HistoryEntry, type HistoryRow, toHistoryEntry } from '../events/event.service';
import { type Package, type PackageRow, toPackage } from '../packages/package.service';

export const BOOKING_PAGE_SIZE = 25;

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

export interface BookingDetails extends WeddingDetails {
  /** Digits with the country code, such as 60123456789. */
  contactPhone: string;
}

/** A booking to save. The database refuses it when `totalSen` is no longer its price. */
export interface NewBooking extends BookingDetails {
  packageId: string;
  addons: readonly AddonLine[];
  totalSen: number;
}

/** The package as it was when it was chosen. Later package changes do not reach it. */
export interface AgreedPackage {
  priceSen: number;
  contents: Package;
}

export interface BookingRequest extends WeddingDetails {
  id: string;
  /** Such as VWD-2026-000123. For people only: links and requests use the ID. It never changes. */
  reference: string;
  customerId: string;
  customerName: string;
  customerEmail: string;
  customerIsActive: boolean;
  status: RequestStatus;
  createdAt: string;
  /** The event it became. Null until it is paid. */
  eventId: string | null;
  /** Null for an older booking, from before customers entered one. */
  contactPhone: string | null;
  /** Null for an older booking whose customer asked for advice. */
  agreedPackage: AgreedPackage | null;
  /** With the names and prices that were agreed. */
  addons: AddonLine[];
  /** The package and all add-ons. Null until a package is chosen. */
  totalSen: number | null;
  /** The total that an Admin approved last. Null before the first approval. */
  approvedTotalSen: number | null;
  /** The package or add-ons changed, and no Admin has confirmed yet that the customer knows. */
  customerUpdateNeeded: boolean;
  /** Changes with every correction. Approving and confirming name the version that the Admin read. */
  version: string;
  /** Why an Admin declined or cancelled it. */
  closingReason: string | null;
}

export interface BookingRequestPage {
  requests: BookingRequest[];
  hasNextPage: boolean;
}

export interface BookingFilter {
  status?: RequestFilter;
  customerId?: string;
  /** A booking reference or a part of it. */
  reference?: string;
}

export interface Payment {
  amountSen: number;
  reference: string;
  paidOn: string;
}

/** open: submitted or approved. */
export type RequestFilter = RequestStatus | 'open';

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
  /** Paid with the test bank that Vowed had before launch, so it is not revenue. */
  isSimulated: boolean;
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
  | 'price-changed'
  | 'addon-unavailable'
  | 'quantity-exceeded'
  | 'option-conflict'
  | 'customer-not-informed'
  | 'amount-mismatch'
  | 'not-open'
  | 'nothing-to-change'
  | 'duplicate-request'
  | 'payment-recorded'
  | 'booking-reference-given'
  | 'unavailable';

export type BookingResult<T> = { ok: true; value: T } | { ok: false; error: BookingErrorKind };

interface RequestRow {
  id: string;
  reference: string;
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
  contact_phone: string | null;
  addons: AddonLineRow[];
  total_sen: number | null;
  approved_total_sen: number | null;
  customer_update_needed: boolean;
  version: string;
}

/** An add-on of a booking, as every booking API returns it. */
export interface AddonLineRow {
  addon_id: string;
  group_id: string | null;
  name: string;
  unit_price_sen: number;
  quantity: number;
  total_sen: number;
}

interface EventRow {
  id: string;
  event_name: string;
  event_date: string;
  package_name: string;
  status: EventStatus;
  retention_ends_on: string;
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
      reference_search: filter.reference ?? null,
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

  /** The newest entries about the booking, up to its payment. */
  async listHistory(id: string): Promise<BookingResult<HistoryEntry[]>> {
    const result = await this.call<HistoryRow[]>('list_booking_history', { target_request_id: id });
    return result.ok ? { ok: true, value: result.value.map(toHistoryEntry) } : result;
  }

  /** Returns the ID of the new request, which waits for payment. */
  createRequest(customerId: string, booking: NewBooking): Promise<BookingResult<string>> {
    return this.call('create_booking_request', {
      target_customer_id: customerId,
      ...bookingParameters(booking),
    });
  }

  /** The customer can pay after this. Refused when the booking is no longer what the Admin saw. */
  approveRequest(
    reviewed: BookingRequest,
    customerInformed: boolean,
  ): Promise<BookingResult<void>> {
    return this.call('approve_booking_request', {
      target_request_id: reviewed.id,
      reviewed_version: reviewed.version,
      customer_informed: customerInformed,
    });
  }

  correctDetails(id: string, details: BookingDetails): Promise<BookingResult<void>> {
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

  /** Replaces all add-ons. Those that were agreed before keep their price. */
  correctAddons(id: string, addons: readonly AddonLine[]): Promise<BookingResult<void>> {
    return this.call('correct_booking_addons', {
      target_request_id: id,
      chosen_addons: addonParameters(addons),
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

  /** Records the full payment and creates the event in one step. Returns the ID of the event. */
  confirmPayment(
    reviewed: BookingRequest,
    payment: Payment,
    customerInformed: boolean,
  ): Promise<BookingResult<string>> {
    return this.call('confirm_booking_payment', {
      target_request_id: reviewed.id,
      reviewed_version: reviewed.version,
      paid_amount_sen: payment.amountSen,
      paid_reference: payment.reference,
      paid_on: payment.paidOn,
      customer_informed: customerInformed,
    });
  }

  async listCustomerEvents(customerId: string): Promise<BookingResult<CustomerEvent[]>> {
    const { data, error, status } = await this.client
      .from('mst_event')
      .select(
        'id, event_name, event_date, package_name, status, retention_ends_on, ' +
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

/** What both a customer and an Admin send to make a booking. */
export function bookingParameters(booking: NewBooking) {
  return {
    target_package_id: booking.packageId,
    ...detailParameters(booking),
    chosen_addons: addonParameters(booking.addons),
    reviewed_total_sen: booking.totalSen,
  };
}

function addonParameters(addons: readonly AddonLine[]) {
  return addons.map(({ addonId, quantity }) => ({ addon_id: addonId, quantity }));
}

export function toAddonLine(row: AddonLineRow): AddonLine {
  return {
    addonId: row.addon_id,
    groupId: row.group_id,
    name: row.name,
    unitPriceSen: row.unit_price_sen,
    quantity: row.quantity,
    totalSen: row.total_sen,
  };
}

function detailParameters(details: BookingDetails) {
  return {
    new_event_name: details.eventName,
    new_event_date: details.eventDate,
    new_venue_name: details.venueName,
    attendance: details.expectedAttendance,
    new_contact_phone: details.contactPhone,
  };
}

function toRequest(row: RequestRow): BookingRequest {
  return {
    id: row.id,
    reference: row.reference,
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
    contactPhone: row.contact_phone,
    addons: row.addons.map(toAddonLine),
    totalSen: row.total_sen,
    approvedTotalSen: row.approved_total_sen,
    customerUpdateNeeded: row.customer_update_needed,
    version: row.version,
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
  };
}

const KIND_BY_DETAIL: Record<string, BookingErrorKind> = {
  CUSTOMER_NOT_FOUND: 'not-found',
  REQUEST_NOT_FOUND: 'not-found',
  CUSTOMER_DEACTIVATED: 'customer-deactivated',
  PACKAGE_UNAVAILABLE: 'package-unavailable',
  REQUEST_CHANGED: 'request-changed',
  REQUEST_NOT_APPROVED: 'not-approved',
  PACKAGE_REQUIRED: 'package-required',
  PRICE_CHANGED: 'price-changed',
  ADDON_UNAVAILABLE: 'addon-unavailable',
  ADDON_QUANTITY_EXCEEDED: 'quantity-exceeded',
  ADDON_OPTION_CONFLICT: 'option-conflict',
  CUSTOMER_NOT_INFORMED: 'customer-not-informed',
  AMOUNT_MISMATCH: 'amount-mismatch',
  REQUEST_NOT_OPEN: 'not-open',
  NOTHING_TO_CHANGE: 'nothing-to-change',
  PAYMENT_ALREADY_RECORDED: 'payment-recorded',
  BOOKING_REFERENCE_GIVEN: 'booking-reference-given',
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
