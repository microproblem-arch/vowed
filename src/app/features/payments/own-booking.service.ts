import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { type AddonOption, type AddonOptionRow, toAddonOption } from '../addons/addon.service';
import type { AddonLine } from '../addons/addon-validation';
import {
  type AddonLineRow,
  type NewBooking,
  type RequestStatus,
  bookingParameters,
  toAddonLine,
} from '../bookings/booking.service';
import type { PublicPackage } from '../packages/package.service';

/** One of the signed-in customer's bookings. */
export interface OwnBooking {
  id: string;
  /** Such as VWD-2026-000123. It never changes. */
  reference: string;
  eventName: string;
  eventDate: string;
  venueName: string;
  status: RequestStatus;
  /** Null for an older booking whose customer asked for advice. */
  packageName: string | null;
  priceSen: number | null;
  /** As agreed. 0 for a booking from before packages had them. */
  printedInvitations: number;
  /** As agreed. Null until a package is chosen. */
  storageGb: number | null;
  addons: AddonLine[];
  /** The package and all add-ons. Null until a package is chosen. */
  totalSen: number | null;
  /** The total that Dua Dara approved last. Null before the first approval. */
  approvedTotalSen: number | null;
  /** Dua Dara changed the package or add-ons, and has not confirmed yet that the customer knows. */
  customerUpdateNeeded: boolean;
}

export type OwnBookingErrorKind =
  | 'signed-out'
  | 'not-found'
  | 'not-open'
  | 'deactivated'
  | 'email-not-verified'
  | 'offer-changed'
  | 'duplicate'
  | 'not-accepted'
  | 'invalid-input'
  | 'unavailable';

export type OwnBookingResult<T> =
  { ok: true; value: T } | { ok: false; error: OwnBookingErrorKind };

export const OWN_BOOKING_ERROR_MESSAGES: Record<OwnBookingErrorKind, string> = {
  'signed-out': 'Your session has ended. Log in again to continue.',
  'not-found': 'This booking could not be found. Reload the page.',
  'not-open': 'This booking can no longer be changed.',
  deactivated: 'This account is deactivated. Contact Dua Dara.',
  'email-not-verified':
    'Your email address is not verified yet. Use the newest email from us to verify it, or contact Dua Dara.',
  'offer-changed':
    'A package, an add-on or a price has just changed. Check your choices and the new total, then send again.',
  duplicate: 'You already have an unpaid booking with this event name and date.',
  'not-accepted': 'This account cannot send a booking. Contact Dua Dara.',
  'invalid-input': 'Some details were not accepted. Check them and try again.',
  unavailable: 'No answer was received. Check your connection and try again.',
};

interface OwnBookingRow {
  id: string;
  reference: string;
  event_name: string;
  event_date: string;
  venue_name: string;
  status: RequestStatus;
  package_name: string | null;
  price_sen: number | null;
  printed_invitations: number;
  storage_gb: number | null;
  addons: AddonLineRow[];
  total_sen: number | null;
  approved_total_sen: number | null;
  customer_update_needed: boolean;
}

interface PublicPackageRow {
  id: string;
  name: string;
  description: string;
  recommended_for: string;
  price_sen: number;
  promo_price_sen: number | null;
  upload_days: number;
  retention_days: number;
  features: PublicPackage['features'];
  themes: PublicPackage['themes'];
  photo_filters: PublicPackage['photoFilters'];
  badge: 'recommended' | 'popular' | null;
  printed_invitations: number;
  storage_gb: number;
}

/**
 * The signed-in customer's own bookings, as documented in supabase/README.md. The database sets the prices,
 * and only an Admin can confirm a payment.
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

  /** Packages on sale. Visitors may read them too. */
  async listPackages(): Promise<OwnBookingResult<PublicPackage[]>> {
    const { data, error, status } = await this.client.rpc('list_public_packages');
    return error
      ? { ok: false, error: loadErrorKind(status) }
      : { ok: true, value: (data as PublicPackageRow[]).map(toPublicPackage) };
  }

  /** Add-ons on sale. Visitors may read them too. */
  async listAddons(): Promise<OwnBookingResult<AddonOption[]>> {
    const { data, error, status } = await this.client.rpc('list_public_addons');
    return error
      ? { ok: false, error: loadErrorKind(status) }
      : { ok: true, value: (data as AddonOptionRow[]).map(toAddonOption) };
  }

  /** Sends a booking for an Admin to approve. Returns the ID of the saved booking. */
  async send(booking: NewBooking): Promise<OwnBookingResult<string>> {
    const { data, error, status } = await this.client.rpc(
      'submit_booking_request',
      bookingParameters(booking),
    );
    return error
      ? { ok: false, error: sendErrorKind(error, status) }
      : { ok: true, value: data as string };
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
}

const KIND_BY_CODE: Record<string, OwnBookingErrorKind> = {
  REQUEST_NOT_OPEN: 'not-open',
  CUSTOMER_DEACTIVATED: 'deactivated',
  EMAIL_NOT_VERIFIED: 'email-not-verified',
  PACKAGE_UNAVAILABLE: 'offer-changed',
  ADDON_UNAVAILABLE: 'offer-changed',
  ADDON_QUANTITY_EXCEEDED: 'offer-changed',
  ADDON_OPTION_CONFLICT: 'offer-changed',
  PRICE_CHANGED: 'offer-changed',
};

function loadErrorKind(status: number): OwnBookingErrorKind {
  // The ID is the only input, so a rejected ID means no such booking.
  return status === 400 ? 'not-found' : status === 401 ? 'signed-out' : 'unavailable';
}

/** Only one unpaid booking may exist for the same customer, event name and date. */
const UNIQUE_VIOLATION = '23505';

function sendErrorKind(
  { code, details }: { code: string; details: string },
  status: number,
): OwnBookingErrorKind {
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
      return KIND_BY_CODE[details] ?? 'unavailable';
  }
}

function toPublicPackage(row: PublicPackageRow): PublicPackage {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    recommendedFor: row.recommended_for,
    priceSen: row.price_sen,
    promoPriceSen: row.promo_price_sen ?? undefined,
    uploadDays: row.upload_days,
    retentionDays: row.retention_days,
    features: row.features,
    themes: row.themes,
    photoFilters: row.photo_filters,
    badge: row.badge ?? undefined,
    printedInvitations: row.printed_invitations,
    storageGb: row.storage_gb,
    status: 'active',
  };
}

function toOwnBooking(row: OwnBookingRow): OwnBooking {
  return {
    id: row.id,
    reference: row.reference,
    eventName: row.event_name,
    eventDate: row.event_date,
    venueName: row.venue_name,
    status: row.status,
    packageName: row.package_name,
    priceSen: row.price_sen,
    printedInvitations: row.printed_invitations,
    storageGb: row.storage_gb,
    addons: row.addons.map(toAddonLine),
    totalSen: row.total_sen,
    approvedTotalSen: row.approved_total_sen,
    customerUpdateNeeded: row.customer_update_needed,
  };
}
