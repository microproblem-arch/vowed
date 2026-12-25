import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';

/** active: customers can add it to a booking. inactive: nobody can. */
export type AddonStatus = 'active' | 'inactive';

/** What someone needs to know to choose an add-on. */
export interface AddonOption {
  id: string;
  name: string;
  description: string;
  unitPriceSen: number;
  /** The most that one booking can have. */
  maxQuantity: number;
}

/** An optional product or service, such as printed QR codes. */
export interface Addon extends AddonOption {
  status: AddonStatus;
}

export type AddonValues = Omit<Addon, 'id'>;

export type AddonErrorKind =
  'invalid-input' | 'name-exists' | 'signed-out' | 'forbidden' | 'not-found' | 'unavailable';

export type AddonResult<T> = { ok: true; value: T } | { ok: false; error: AddonErrorKind };

/** A row of `list_public_addons()`. */
export interface AddonOptionRow {
  id: string;
  name: string;
  description: string;
  unit_price_sen: number;
  max_quantity: number;
}

interface AddonRow extends AddonOptionRow {
  status: AddonStatus;
}

const COLUMNS = 'id, name, description, unit_price_sen, max_quantity, status';

/**
 * Reads and changes `cfg_addon` as documented in supabase/README.md. The row policy enforces Admin access,
 * and a trigger records every change. Bookings keep the name and price they were made with.
 */
@Injectable({ providedIn: 'root' })
export class AddonService {
  private readonly client = inject(SUPABASE_CLIENT);

  async listAddons(): Promise<AddonResult<Addon[]>> {
    const { data, error, status } = await this.client
      .from('cfg_addon')
      .select(COLUMNS)
      .order('name')
      .overrideTypes<AddonRow[], { merge: false }>();
    return error
      ? { ok: false, error: errorKind(error.code, status) }
      : { ok: true, value: data.map(toAddon) };
  }

  async getAddon(id: string): Promise<AddonResult<Addon>> {
    const { data, error, status } = await this.client
      .from('cfg_addon')
      .select(COLUMNS)
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<AddonRow, { merge: false }>();
    if (error) {
      const kind = errorKind(error.code, status);
      // The ID is the only input, so a rejected ID (such as a malformed link) means no such add-on.
      return { ok: false, error: kind === 'invalid-input' ? 'not-found' : kind };
    }
    return data ? { ok: true, value: toAddon(data) } : { ok: false, error: 'not-found' };
  }

  async createAddon(values: AddonValues): Promise<AddonResult<void>> {
    const { error, status } = await this.client.from('cfg_addon').insert(toColumns(values));
    return error
      ? { ok: false, error: errorKind(error.code, status) }
      : { ok: true, value: undefined };
  }

  async updateAddon(id: string, values: AddonValues): Promise<AddonResult<void>> {
    const { data, error, status } = await this.client
      .from('cfg_addon')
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

export function toAddonOption(row: AddonOptionRow): AddonOption {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    unitPriceSen: row.unit_price_sen,
    maxQuantity: row.max_quantity,
  };
}

function toAddon(row: AddonRow): Addon {
  return { ...toAddonOption(row), status: row.status };
}

function toColumns(values: AddonValues): Omit<AddonRow, 'id'> {
  return {
    name: values.name,
    description: values.description,
    unit_price_sen: values.unitPriceSen,
    max_quantity: values.maxQuantity,
    status: values.status,
  };
}

const UNIQUE_VIOLATION = '23505';

function errorKind(code: string, status: number): AddonErrorKind {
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
