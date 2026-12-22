import { DOCUMENT, Injectable, inject } from '@angular/core';
import { Router } from '@angular/router';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { RequestStatus, WeddingDetails } from '../bookings/booking.service';
import type { PackageOption } from '../packages/package.service';

/**
 * started: sent to the bank. pending: the bank has not decided yet. review: the bank reports a payment that
 * could not become a booking, so an Admin looks at it. resolved: the Admin dealt with it.
 */
export type PaymentStatus =
  'started' | 'pending' | 'succeeded' | 'failed' | 'cancelled' | 'review' | 'resolved';

export type SimulatedOutcome = 'succeeded' | 'failed' | 'pending' | 'cancelled';

/** One of the signed-in customer's bookings. */
export interface OwnBooking {
  id: string;
  eventName: string;
  eventDate: string;
  venueName: string;
  status: RequestStatus;
  /** Null until a package was chosen. */
  packageName: string | null;
  priceSen: number | null;
  canPayOnline: boolean;
  latestPayment: { id: string; status: PaymentStatus } | null;
}

export interface OnlinePayment {
  id: string;
  eventName: string;
  amountSen: number;
  status: PaymentStatus;
  isSimulated: boolean;
  checkoutUrl: string | null;
}

export type OwnBookingErrorKind =
  | 'signed-out'
  | 'not-found'
  | 'not-approved'
  | 'not-open'
  | 'pending'
  | 'in-review'
  | 'date-passed'
  | 'closed'
  | 'deactivated'
  | 'not-offered'
  | 'duplicate'
  | 'not-accepted'
  | 'invalid-input'
  | 'unavailable';

export type OwnBookingResult<T> =
  { ok: true; value: T } | { ok: false; error: OwnBookingErrorKind };

export const OWN_BOOKING_ERROR_MESSAGES: Record<OwnBookingErrorKind, string> = {
  'signed-out': 'Your session has ended. Log in again to continue.',
  'not-found': 'This booking or payment could not be found. Check the link.',
  'not-approved': 'Dua Dara has not approved this booking yet.',
  'not-open': 'This booking is no longer waiting for payment.',
  pending: 'The bank is still processing a payment for this booking.',
  'in-review': 'Dua Dara is checking an earlier payment for this booking. Do not pay again.',
  'date-passed': 'The wedding date has passed. Contact Dua Dara before you pay.',
  closed: 'This payment has already ended. Start a new one from your bookings.',
  deactivated: 'This account is deactivated. Contact Dua Dara.',
  'not-offered': 'Online payment is not available. Contact Dua Dara to pay.',
  duplicate: 'You already have an unpaid booking with this event name and date.',
  'not-accepted':
    'This booking was not accepted. The package may no longer be on sale. Reload the page and try again.',
  'invalid-input': 'Some details were not accepted. Check them and try again.',
  unavailable: 'No answer was received. Check your connection and try again.',
};

interface OwnBookingRow {
  id: string;
  event_name: string;
  event_date: string;
  venue_name: string;
  status: RequestStatus;
  package_name: string | null;
  price_sen: number | null;
  can_pay_online: boolean;
  payment_id: string | null;
  payment_status: PaymentStatus | null;
}

interface PublicPackageRow {
  id: string;
  name: string;
  recommended_for: string;
  price_sen: number;
  promo_price_sen: number | null;
  upload_days: number;
  retention_days: number;
}

interface PaymentRow {
  id: string;
  amount_sen: number;
  status: PaymentStatus;
  is_simulated: boolean;
  checkout_url: string | null;
  trn_booking_request: { event_name: string };
}

/**
 * The signed-in customer's own bookings and online payments, as documented in supabase/README.md. The price,
 * amount and outcome come from the backend. This service never reports a payment as paid.
 */
@Injectable({ providedIn: 'root' })
export class OwnBookingService {
  private readonly client = inject(SUPABASE_CLIENT);

  async listBookings(): Promise<OwnBookingResult<OwnBooking[]>> {
    const { data, error, status } = await this.client.rpc('list_own_bookings');
    return error
      ? { ok: false, error: loadErrorKind(status) }
      : { ok: true, value: (data as OwnBookingRow[]).map(toOwnBooking) };
  }

  /** Packages on sale. */
  async listPackages(): Promise<OwnBookingResult<PackageOption[]>> {
    const { data, error, status } = await this.client.rpc('list_public_packages');
    return error
      ? { ok: false, error: loadErrorKind(status) }
      : { ok: true, value: (data as PublicPackageRow[]).map(toPackageOption) };
  }

  /** Sends a booking for an Admin to approve. Without a package, Dua Dara suggests one. */
  async send(details: WeddingDetails, packageId: string | null): Promise<OwnBookingResult<void>> {
    const { data } = await this.client.auth.getSession();
    if (!data.session) {
      return { ok: false, error: 'signed-out' };
    }
    const { error, status } = await this.client.from('trn_booking_request').insert({
      // The row policy refuses any other customer.
      customer_id: data.session.user.id,
      event_name: details.eventName,
      event_date: details.eventDate,
      venue_name: details.venueName,
      expected_attendance: details.expectedAttendance,
      package_id: packageId,
    });
    return error
      ? { ok: false, error: sendErrorKind(error.code, status) }
      : { ok: true, value: undefined };
  }

  /** Stops an unpaid booking for good. */
  async withdraw(bookingId: string): Promise<OwnBookingResult<void>> {
    const { error, status } = await this.client.rpc('withdraw_booking_request', {
      target_request_id: bookingId,
    });
    return error
      ? { ok: false, error: KIND_BY_CODE[error.details] ?? loadErrorKind(status) }
      : { ok: true, value: undefined };
  }

  async getPayment(id: string): Promise<OwnBookingResult<OnlinePayment>> {
    const { data, error, status } = await this.client
      .from('trn_payment')
      .select('id, amount_sen, status, is_simulated, checkout_url, trn_booking_request(event_name)')
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<PaymentRow, { merge: false }>();
    if (error) {
      return { ok: false, error: loadErrorKind(status) };
    }
    return data ? { ok: true, value: toPayment(data) } : { ok: false, error: 'not-found' };
  }

  /** Returns the address of the bank page. An open payment is continued, not repeated. */
  async start(bookingId: string): Promise<OwnBookingResult<string>> {
    const result = await this.call<{ checkout_url: string }>({
      action: 'start',
      request_id: bookingId,
    });
    return result.ok ? { ok: true, value: result.value.checkout_url } : result;
  }

  /** Plays the bank for a simulated payment. The backend refuses it for any other payment. */
  async simulate(
    paymentId: string,
    outcome: SimulatedOutcome,
  ): Promise<OwnBookingResult<PaymentStatus>> {
    const result = await this.call<{ status: PaymentStatus }>({
      action: 'simulate',
      payment_id: paymentId,
      outcome,
    });
    return result.ok ? { ok: true, value: result.value.status } : result;
  }

  private async call<T>(body: object): Promise<OwnBookingResult<T>> {
    try {
      const { data, error } = await this.client.functions.invoke<T>('payment', { body });
      if (data && !error) {
        return { ok: true, value: data };
      }
      const code =
        error instanceof FunctionsHttpError ? (await error.context.json())?.code : undefined;
      return { ok: false, error: KIND_BY_CODE[code] ?? 'unavailable' };
    } catch {
      return { ok: false, error: 'unavailable' };
    }
  }
}

/** Opens the bank page. The simulated bank is a page of this app, and a real one another website. */
@Injectable({ providedIn: 'root' })
export class CheckoutRedirect {
  private readonly router = inject(Router);
  private readonly document = inject(DOCUMENT);

  async open(url: string): Promise<void> {
    if (url.startsWith('/')) {
      await this.router.navigateByUrl(url);
    } else {
      this.document.location.assign(url);
    }
  }
}

const KIND_BY_CODE: Record<string, OwnBookingErrorKind> = {
  UNAUTHENTICATED: 'signed-out',
  REQUEST_NOT_FOUND: 'not-found',
  PAYMENT_NOT_FOUND: 'not-found',
  INVALID_INPUT: 'not-found',
  REQUEST_NOT_APPROVED: 'not-approved',
  REQUEST_NOT_OPEN: 'not-open',
  NOTHING_TO_PAY: 'not-offered',
  PAYMENT_PENDING: 'pending',
  PAYMENT_IN_REVIEW: 'in-review',
  UPLOAD_PERIOD_ENDED: 'date-passed',
  PAYMENT_CLOSED: 'closed',
  CUSTOMER_DEACTIVATED: 'deactivated',
  ONLINE_PAYMENT_UNAVAILABLE: 'not-offered',
};

function loadErrorKind(status: number): OwnBookingErrorKind {
  // The ID is the only input, so a rejected ID (such as a malformed link) means no such payment.
  return status === 400 ? 'not-found' : status === 401 ? 'signed-out' : 'unavailable';
}

/** Only one unpaid booking may exist for the same customer, event name and date. */
const UNIQUE_VIOLATION = '23505';

function sendErrorKind(code: string, status: number): OwnBookingErrorKind {
  if (code === UNIQUE_VIOLATION) {
    return 'duplicate';
  }
  switch (status) {
    case 400:
      return 'invalid-input';
    case 401:
      return 'signed-out';
    case 403:
      return 'not-accepted';
    default:
      return 'unavailable';
  }
}

function toPackageOption(row: PublicPackageRow): PackageOption {
  return {
    id: row.id,
    name: row.name,
    recommendedFor: row.recommended_for,
    priceSen: row.price_sen,
    promoPriceSen: row.promo_price_sen ?? undefined,
    uploadDays: row.upload_days,
    retentionDays: row.retention_days,
    status: 'active',
  };
}

function toOwnBooking(row: OwnBookingRow): OwnBooking {
  return {
    id: row.id,
    eventName: row.event_name,
    eventDate: row.event_date,
    venueName: row.venue_name,
    status: row.status,
    packageName: row.package_name,
    priceSen: row.price_sen,
    canPayOnline: row.can_pay_online,
    latestPayment:
      row.payment_id && row.payment_status
        ? { id: row.payment_id, status: row.payment_status }
        : null,
  };
}

function toPayment(row: PaymentRow): OnlinePayment {
  return {
    id: row.id,
    eventName: row.trn_booking_request.event_name,
    amountSen: row.amount_sen,
    status: row.status,
    isSimulated: row.is_simulated,
    checkoutUrl: row.checkout_url,
  };
}
