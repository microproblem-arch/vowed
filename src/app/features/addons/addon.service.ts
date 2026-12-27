import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';

/** active: customers can add it to a booking. inactive: nobody can. */
export type AddonStatus = 'active' | 'inactive';

/** A service with options, such as an ice cream booth. A booking has at most one option of each. */
export interface AddonGroup {
  id: string;
  name: string;
  description: string;
  displayOrder: number;
}

/** What someone needs to know to choose an add-on. */
export interface AddonOption {
  id: string;
  name: string;
  description: string;
  unitPriceSen: number;
  /** The most that one booking can have. Always 1 for an option of a service. */
  maxQuantity: number;
  /** The service that it is an option of. Null when it is sold on its own. */
  group: Pick<AddonGroup, 'id' | 'name' | 'description'> | null;
  /** Its name in a booking, such as "Ice cream booth: 200 servings". */
  lineName: string;
}

/** An optional product or service, such as printed QR codes. */
export interface Addon extends AddonOption {
  status: AddonStatus;
  displayOrder: number;
}

export type AddonValues = Omit<Addon, 'id' | 'group' | 'lineName'> & { groupId: string | null };
export type AddonGroupValues = Omit<AddonGroup, 'id'>;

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
  group_id: string | null;
  group_name: string | null;
  group_description: string | null;
}

interface AddonGroupRow {
  id: string;
  name: string;
  description: string;
  display_order: number;
}

interface AddonRow {
  id: string;
  name: string;
  description: string;
  unit_price_sen: number;
  max_quantity: number;
  status: AddonStatus;
  display_order: number;
  cfg_addon_group: AddonGroupRow | null;
}

const GROUP_COLUMNS = 'id, name, description, display_order';
const COLUMNS =
  'id, name, description, unit_price_sen, max_quantity, status, display_order, ' +
  `cfg_addon_group(${GROUP_COLUMNS})`;

/**
 * Reads and changes `cfg_addon` and `cfg_addon_group` as documented in supabase/README.md. The row policy enforces Admin access,
 * and a trigger records every change. Bookings keep the name and price they were made with.
 */
@Injectable({ providedIn: 'root' })
export class AddonService {
  private readonly client = inject(SUPABASE_CLIENT);

  /** In the order that customers see. */
  async listAddons(): Promise<AddonResult<Addon[]>> {
    const { data, error, status } = await this.client
      .from('cfg_addon')
      .select(COLUMNS)
      .overrideTypes<AddonRow[], { merge: false }>();
    return error
      ? { ok: false, error: errorKind(error.code, status) }
      : { ok: true, value: data.sort(byDisplayOrder).map(toAddon) };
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

  async listGroups(): Promise<AddonResult<AddonGroup[]>> {
    const { data, error, status } = await this.client
      .from('cfg_addon_group')
      .select(GROUP_COLUMNS)
      .order('display_order')
      .order('name')
      .overrideTypes<AddonGroupRow[], { merge: false }>();
    return error
      ? { ok: false, error: errorKind(error.code, status) }
      : { ok: true, value: data.map(toGroup) };
  }

  async getGroup(id: string): Promise<AddonResult<AddonGroup>> {
    const { data, error, status } = await this.client
      .from('cfg_addon_group')
      .select(GROUP_COLUMNS)
      .eq('id', id)
      .maybeSingle()
      .overrideTypes<AddonGroupRow, { merge: false }>();
    if (error) {
      const kind = errorKind(error.code, status);
      return { ok: false, error: kind === 'invalid-input' ? 'not-found' : kind };
    }
    return data ? { ok: true, value: toGroup(data) } : { ok: false, error: 'not-found' };
  }

  async createGroup(values: AddonGroupValues): Promise<AddonResult<void>> {
    const { error, status } = await this.client
      .from('cfg_addon_group')
      .insert(toGroupColumns(values));
    return error
      ? { ok: false, error: errorKind(error.code, status) }
      : { ok: true, value: undefined };
  }

  async updateGroup(id: string, values: AddonGroupValues): Promise<AddonResult<void>> {
    const { data, error, status } = await this.client
      .from('cfg_addon_group')
      .update(toGroupColumns(values))
      .eq('id', id)
      .select('id');
    if (error) {
      return { ok: false, error: errorKind(error.code, status) };
    }
    return data.length === 1 ? { ok: true, value: undefined } : { ok: false, error: 'not-found' };
  }
}

/** Mirrors the name that the database gives the line of a booking. */
export function addonLineName(group: { name: string } | null, name: string): string {
  return group ? `${group.name}: ${name}` : name;
}

export function toAddonOption(row: AddonOptionRow): AddonOption {
  const group = row.group_id
    ? { id: row.group_id, name: row.group_name!, description: row.group_description! }
    : null;
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    unitPriceSen: row.unit_price_sen,
    maxQuantity: row.max_quantity,
    group,
    lineName: addonLineName(group, row.name),
  };
}

function toAddon({ cfg_addon_group: group, ...row }: AddonRow): Addon {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    unitPriceSen: row.unit_price_sen,
    maxQuantity: row.max_quantity,
    group: group && { id: group.id, name: group.name, description: group.description },
    lineName: addonLineName(group, row.name),
    status: row.status,
    displayOrder: row.display_order,
  };
}

function toGroup(row: AddonGroupRow): AddonGroup {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    displayOrder: row.display_order,
  };
}

function toGroupColumns(values: AddonGroupValues): Omit<AddonGroupRow, 'id'> {
  return {
    name: values.name,
    description: values.description,
    display_order: values.displayOrder,
  };
}

/** The order of `list_public_addons()`: services and single add-ons together, options inside their service. */
function byDisplayOrder(a: AddonRow, b: AddonRow): number {
  const [placeA, placeB] = [a.cfg_addon_group ?? a, b.cfg_addon_group ?? b];
  return (
    placeA.display_order - placeB.display_order ||
    placeA.name.localeCompare(placeB.name) ||
    a.display_order - b.display_order ||
    a.name.localeCompare(b.name)
  );
}

function toColumns(values: AddonValues) {
  return {
    name: values.name,
    description: values.description,
    unit_price_sen: values.unitPriceSen,
    max_quantity: values.maxQuantity,
    status: values.status,
    group_id: values.groupId,
    display_order: values.displayOrder,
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
