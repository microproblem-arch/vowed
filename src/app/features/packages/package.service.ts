import { Injectable, inject } from '@angular/core';
import type { WeddingTheme } from '../../core/models/wedding-event.model';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { PhotoFilter } from '../guest/camera/camera-presets';

/** active: sold publicly. hidden: only an Admin can assign it. inactive: cannot be sold. */
export type PackageStatus = 'active' | 'hidden' | 'inactive';

export type PackageFeature =
  | 'invitation'
  | 'qr'
  | 'camera'
  | 'gallery_upload'
  | 'video'
  | 'wishes'
  | 'guest_album'
  | 'download';

export interface Package {
  id: string;
  name: string;
  description: string;
  /** Guidance such as "Up to 300 guests". It is never enforced. */
  recommendedFor: string;
  priceSen: number;
  /** Set only while a promotion is running. The database then charges this price. */
  promoPriceSen?: number;
  /** Days after the event date. */
  uploadDays: number;
  /** Days after the event date. Always longer than the upload period. */
  retentionDays: number;
  features: readonly PackageFeature[];
  themes: readonly WeddingTheme[];
  photoFilters: readonly PhotoFilter[];
  /** The limit for all photos of an event together. Customers see it before they book. */
  storageGb: number;
  /** Printed cards that the package includes. 0 for none. */
  printedInvitations: number;
  status: PackageStatus;
}

/** What someone needs to know to choose a package. Couples may see all of it. */
export type PackageOption = Pick<
  Package,
  | 'id'
  | 'name'
  | 'recommendedFor'
  | 'priceSen'
  | 'promoPriceSen'
  | 'uploadDays'
  | 'retentionDays'
  | 'storageGb'
  | 'printedInvitations'
  | 'status'
>;

/** What visitors may see of a package on sale. */
export type PublicPackage = PackageOption &
  Pick<Package, 'description' | 'features' | 'themes' | 'photoFilters'> & {
    badge?: 'recommended' | 'popular';
  };

/** What a booking made now would cost, without add-ons. */
export function currentPriceSen(option: Pick<Package, 'priceSen' | 'promoPriceSen'>): number {
  return option.promoPriceSen ?? option.priceSen;
}

/** Every package includes these. The database refuses one without them. */
export const STANDARD_FEATURES: readonly PackageFeature[] = ['qr', 'download'];

/** Not built yet, so the database refuses a package that offers it. Bookings and events from before keep it. */
export const PAUSED_FEATURE: PackageFeature = 'video';

export type PackageValues = Omit<Package, 'id' | 'promoPriceSen'>;

export type PackageErrorKind =
  'invalid-input' | 'name-exists' | 'signed-out' | 'forbidden' | 'not-found' | 'unavailable';

export type PackageResult<T> = { ok: true; value: T } | { ok: false; error: PackageErrorKind };

/** Columns of `cfg_package`. A booking request keeps a copy of them. */
export interface PackageRow {
  id: string;
  name: string;
  description: string;
  recommended_for: string;
  price_sen: number;
  promo_price_sen: number | null;
  promo_starts_at: string | null;
  promo_ends_at: string | null;
  upload_days: number;
  retention_days: number;
  features: PackageFeature[];
  themes: WeddingTheme[];
  photo_filters: PhotoFilter[];
  storage_allocation_gb: number;
  /** Missing in the copy of a booking from before packages could include them. */
  printed_invitations?: number;
  status: PackageStatus;
}

// Promotions, badges and display order cannot be edited yet, so they are never overwritten.
const COLUMNS =
  'id, name, description, recommended_for, price_sen, promo_price_sen, promo_starts_at, ' +
  'promo_ends_at, upload_days, retention_days, features, themes, photo_filters, storage_allocation_gb, ' +
  'printed_invitations, status';

/**
 * Reads and changes `cfg_package` as documented in supabase/README.md. The row policy enforces Admin
 * access, constraints reject inconsistent packages, and a trigger records every change.
 */
@Injectable({ providedIn: 'root' })
export class PackageService {
  private readonly client = inject(SUPABASE_CLIENT);

  async listPackages(): Promise<PackageResult<Package[]>> {
    const { data, error, status } = await this.client
      .from('cfg_package')
      .select(COLUMNS)
      .order('display_order')
      .order('name')
      .overrideTypes<PackageRow[], { merge: false }>();
    return error
      ? { ok: false, error: errorKind(error.code, status) }
      : { ok: true, value: data.map(toPackage) };
  }

  async getPackage(id: string): Promise<PackageResult<Package>> {
    const { data, error, status } = await this.client
      .from('cfg_package')
      .select(COLUMNS)
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<PackageRow, { merge: false }>();
    if (error) {
      const kind = errorKind(error.code, status);
      // The ID is the only input, so a rejected ID (such as a malformed link) means no such package.
      return { ok: false, error: kind === 'invalid-input' ? 'not-found' : kind };
    }
    return data ? { ok: true, value: toPackage(data) } : { ok: false, error: 'not-found' };
  }

  async createPackage(values: PackageValues): Promise<PackageResult<void>> {
    const { error, status } = await this.client.from('cfg_package').insert(toColumns(values));
    return error
      ? { ok: false, error: errorKind(error.code, status) }
      : { ok: true, value: undefined };
  }

  /** Events that were already sold keep the values they were booked with. */
  async updatePackage(id: string, values: PackageValues): Promise<PackageResult<void>> {
    const { data, error, status } = await this.client
      .from('cfg_package')
      .update(toColumns(values))
      .eq('id', id)
      .select('id');
    if (error) {
      return { ok: false, error: errorKind(error.code, status) };
    }
    // A row that is missing or hidden by the row policy is not an error to PostgREST.
    return data.length === 1 ? { ok: true, value: undefined } : { ok: false, error: 'not-found' };
  }
}

export function toPackage(row: PackageRow): Package {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    recommendedFor: row.recommended_for,
    priceSen: row.price_sen,
    promoPriceSen: runningPromoPrice(row),
    uploadDays: row.upload_days,
    retentionDays: row.retention_days,
    features: row.features,
    themes: row.themes,
    photoFilters: row.photo_filters,
    storageGb: row.storage_allocation_gb,
    printedInvitations: row.printed_invitations ?? 0,
    status: row.status,
  };
}

function runningPromoPrice(row: PackageRow): number | undefined {
  const { promo_price_sen, promo_starts_at, promo_ends_at } = row;
  if (promo_price_sen === null || !promo_starts_at || !promo_ends_at) {
    return undefined;
  }
  const now = Date.now();
  return now >= Date.parse(promo_starts_at) && now < Date.parse(promo_ends_at)
    ? promo_price_sen
    : undefined;
}

type EditableColumns = Omit<
  PackageRow,
  'id' | 'promo_price_sen' | 'promo_starts_at' | 'promo_ends_at'
>;

function toColumns(values: PackageValues): EditableColumns {
  return {
    name: values.name,
    description: values.description,
    recommended_for: values.recommendedFor,
    price_sen: values.priceSen,
    upload_days: values.uploadDays,
    retention_days: values.retentionDays,
    features: [...values.features],
    themes: [...values.themes],
    photo_filters: [...values.photoFilters],
    storage_allocation_gb: values.storageGb,
    printed_invitations: values.printedInvitations,
    status: values.status,
  };
}

const UNIQUE_VIOLATION = '23505';

function errorKind(code: string, status: number): PackageErrorKind {
  if (code === UNIQUE_VIOLATION) {
    return 'name-exists';
  }
  switch (status) {
    case 400:
      return 'invalid-input';
    case 401:
      return 'signed-out';
    case 403:
      return 'forbidden';
    default:
      return 'unavailable';
  }
}
