import { Injectable } from '@angular/core';
import type {
  Package,
  PackageResult,
  PackageService,
  PackageValues,
} from '../../features/packages/package.service';
import { ALL_PHOTO_FILTERS } from '../../features/guest/camera/camera-presets';
import { SAMPLE_PACKAGES } from '../data/sample-bookings';

/** The public members of PackageService, so the demo stand-in must keep the same contract. */
type PackageApi = { [K in keyof PackageService]: PackageService[K] };

/** SAMPLE quantities. The client has not confirmed any. */
const SAMPLE_PRINTED_INVITATIONS: Partial<Record<string, number>> = { classic: 20, grand: 50 };

/** In-memory package management for the client demo. Changes last until the page is reloaded. */
@Injectable()
export class DemoPackageService implements PackageApi {
  // The booking screens show the same sample packages, so names and prices come from there.
  private packages: Package[] = SAMPLE_PACKAGES.map((sample) => ({
    id: sample.id,
    name: sample.name,
    description: sample.description,
    recommendedFor: sample.recommendedFor,
    priceSen: sample.priceSen,
    uploadDays: 7,
    retentionDays: sample.retentionMonths * 30,
    features: ['invitation', 'qr', 'camera', 'gallery_upload', 'wishes', 'guest_album', 'download'],
    themes: sample.themes,
    photoFilters: ALL_PHOTO_FILTERS,
    storageGb: sample.internalStorageGb,
    printedInvitations: SAMPLE_PRINTED_INVITATIONS[sample.id] ?? 0,
    status: sample.status,
  }));

  async listPackages(): Promise<PackageResult<Package[]>> {
    return { ok: true, value: this.packages };
  }

  async getPackage(id: string): Promise<PackageResult<Package>> {
    const found = this.packages.find((item) => item.id === id);
    return found ? { ok: true, value: found } : { ok: false, error: 'not-found' };
  }

  async createPackage(values: PackageValues): Promise<PackageResult<void>> {
    if (this.packages.some(({ name }) => name === values.name)) {
      return { ok: false, error: 'name-exists' };
    }
    this.packages = [...this.packages, { ...values, id: crypto.randomUUID() }];
    return { ok: true, value: undefined };
  }

  async updatePackage(id: string, values: PackageValues): Promise<PackageResult<void>> {
    if (this.packages.some((item) => item.name === values.name && item.id !== id)) {
      return { ok: false, error: 'name-exists' };
    }
    this.packages = this.packages.map((item) => (item.id === id ? { ...values, id } : item));
    return { ok: true, value: undefined };
  }
}
