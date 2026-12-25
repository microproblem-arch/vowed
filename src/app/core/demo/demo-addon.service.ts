import { Injectable } from '@angular/core';
import type {
  Addon,
  AddonResult,
  AddonService,
  AddonValues,
} from '../../features/addons/addon.service';
import { toAddonLines } from '../../features/addons/addon-validation';

/** The public members of AddonService, so the demo stand-in must keep the same contract. */
type AddonApi = { [K in keyof AddonService]: AddonService[K] };

/** SAMPLE add-ons and prices, not commercial offers. */
const SAMPLE_ADDONS: Addon[] = [
  {
    id: 'demo-booth',
    name: 'Ice cream booth',
    description: 'An ice cream booth at your venue',
    unitPriceSen: 45000,
    maxQuantity: 1,
    status: 'active',
  },
  {
    id: 'demo-qr',
    name: 'Printed QR code',
    description: 'A printed card with your QR code for guest tables',
    unitPriceSen: 200,
    maxQuantity: 100,
    status: 'active',
  },
];

export const SAMPLE_ADDON_LINES = toAddonLines(SAMPLE_ADDONS, { 'demo-qr': 20 });

/** In-memory add-ons for the client demo. Changes last until the page is reloaded. */
@Injectable()
export class DemoAddonService implements AddonApi {
  private addons = SAMPLE_ADDONS;

  async listAddons(): Promise<AddonResult<Addon[]>> {
    return { ok: true, value: this.addons };
  }

  async getAddon(id: string): Promise<AddonResult<Addon>> {
    const found = this.addons.find((item) => item.id === id);
    return found ? { ok: true, value: found } : { ok: false, error: 'not-found' };
  }

  async createAddon(values: AddonValues): Promise<AddonResult<void>> {
    if (this.addons.some(({ name }) => name === values.name)) {
      return { ok: false, error: 'name-exists' };
    }
    this.addons = [...this.addons, { ...values, id: crypto.randomUUID() }];
    return { ok: true, value: undefined };
  }

  async updateAddon(id: string, values: AddonValues): Promise<AddonResult<void>> {
    if (this.addons.some((item) => item.name === values.name && item.id !== id)) {
      return { ok: false, error: 'name-exists' };
    }
    this.addons = this.addons.map((item) => (item.id === id ? { ...values, id } : item));
    return { ok: true, value: undefined };
  }
}
