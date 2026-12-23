/**
 * SAMPLE view models for the demo packages and the Admin dashboard, which still shows sample data. The real
 * package model is in features/packages/package.service.ts.
 */
import { WeddingTheme } from './wedding-event.model';

export type PackageStatus = 'active' | 'hidden';

export type PackageFeature = 'invitation' | 'qr' | 'camera' | 'wishes' | 'guestAlbum' | 'download';

export interface ServicePackage {
  id: string;
  name: string;
  description: string;
  /** Price per event in sen (RM × 100). */
  priceSen: number;
  /** Maximum guests who can join the event album. */
  guestCapacity: number;
  photosPerGuest: number;
  retentionMonths: number;
  features: PackageFeature[];
  themes: WeddingTheme[];
  /** Admin-only internal allocation. Never expose it in Couple or guest views. */
  internalStorageGb: number;
  recommendedFor: string;
  status: PackageStatus;
}

export type BookingStatus = 'draft' | 'published' | 'completed';

export function formatRm(sen: number): string {
  const decimals = sen % 100 === 0 ? 0 : 2;
  const amount = (sen / 100).toLocaleString('en-MY', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `RM ${amount}`;
}
