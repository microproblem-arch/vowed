import { Injectable } from '@angular/core';
import {
  type Addon,
  type AddonGroup,
  type AddonGroupValues,
  type AddonResult,
  type AddonService,
  type AddonValues,
  addonLineName,
} from '../../features/addons/addon.service';
import { toAddonLines } from '../../features/addons/addon-validation';

/** The public members of AddonService, so the demo stand-in must keep the same contract. */
type AddonApi = { [K in keyof AddonService]: AddonService[K] };

/** SAMPLE services, add-ons and prices, not commercial offers. */
const SAMPLE_GROUPS: AddonGroup[] = [
  {
    id: 'demo-booth-service',
    name: 'Ice cream booth',
    description: 'An ice cream booth at your venue',
    displayOrder: 1,
  },
];

const option = (id: string, name: string, unitPriceSen: number, displayOrder: number): Addon => ({
  id,
  name,
  description: '',
  unitPriceSen,
  maxQuantity: 1,
  status: 'active',
  group: SAMPLE_GROUPS[0],
  lineName: addonLineName(SAMPLE_GROUPS[0], name),
  displayOrder,
});

const SAMPLE_ADDONS: Addon[] = [
  option('demo-booth-50', '50 servings', 30000, 1),
  option('demo-booth', '100 servings', 45000, 2),
  {
    id: 'demo-qr',
    name: 'Printed QR code',
    description: 'A printed card with your QR code for guest tables',
    unitPriceSen: 200,
    maxQuantity: 100,
    status: 'active',
    group: null,
    lineName: 'Printed QR code',
    displayOrder: 2,
  },
  {
    id: 'demo-cards',
    name: 'Extra printed invitation',
    description: 'One more printed card, on top of those in your package',
    unitPriceSen: 300,
    maxQuantity: 500,
    status: 'active',
    group: null,
    lineName: 'Extra printed invitation',
    displayOrder: 3,
  },
];

export const SAMPLE_ADDON_LINES = toAddonLines(SAMPLE_ADDONS, { 'demo-qr': 20 });

/** In-memory add-ons for the client demo. Changes last until the page is reloaded. */
@Injectable()
export class DemoAddonService implements AddonApi {
  private groups = SAMPLE_GROUPS;
  private addons = SAMPLE_ADDONS;

  async listAddons(): Promise<AddonResult<Addon[]>> {
    return { ok: true, value: this.addons };
  }

  async getAddon(id: string): Promise<AddonResult<Addon>> {
    const found = this.addons.find((item) => item.id === id);
    return found ? { ok: true, value: found } : { ok: false, error: 'not-found' };
  }

  async createAddon(values: AddonValues): Promise<AddonResult<void>> {
    if (this.isTaken(values)) {
      return { ok: false, error: 'name-exists' };
    }
    this.addons = [...this.addons, this.toAddon(crypto.randomUUID(), values)];
    return { ok: true, value: undefined };
  }

  async updateAddon(id: string, values: AddonValues): Promise<AddonResult<void>> {
    if (this.isTaken(values, id)) {
      return { ok: false, error: 'name-exists' };
    }
    this.addons = this.addons.map((item) => (item.id === id ? this.toAddon(id, values) : item));
    return { ok: true, value: undefined };
  }

  async listGroups(): Promise<AddonResult<AddonGroup[]>> {
    return { ok: true, value: this.groups };
  }

  async getGroup(id: string): Promise<AddonResult<AddonGroup>> {
    const found = this.groups.find((item) => item.id === id);
    return found ? { ok: true, value: found } : { ok: false, error: 'not-found' };
  }

  async createGroup(values: AddonGroupValues): Promise<AddonResult<void>> {
    if (this.groups.some(({ name }) => name === values.name)) {
      return { ok: false, error: 'name-exists' };
    }
    this.groups = [...this.groups, { ...values, id: crypto.randomUUID() }];
    return { ok: true, value: undefined };
  }

  async updateGroup(id: string, values: AddonGroupValues): Promise<AddonResult<void>> {
    if (this.groups.some((item) => item.name === values.name && item.id !== id)) {
      return { ok: false, error: 'name-exists' };
    }
    const changed = { ...values, id };
    this.groups = this.groups.map((item) => (item.id === id ? changed : item));
    this.addons = this.addons.map((item) =>
      item.group?.id === id
        ? { ...item, group: changed, lineName: addonLineName(changed, item.name) }
        : item,
    );
    return { ok: true, value: undefined };
  }

  /** Names are unique within a service, and among the add-ons without one. */
  private isTaken({ name, groupId }: AddonValues, ownId?: string): boolean {
    return this.addons.some(
      (item) => item.name === name && (item.group?.id ?? null) === groupId && item.id !== ownId,
    );
  }

  private toAddon(id: string, { groupId, ...values }: AddonValues): Addon {
    const group = this.groups.find((item) => item.id === groupId) ?? null;
    return { ...values, id, group, lineName: addonLineName(group, values.name) };
  }
}
