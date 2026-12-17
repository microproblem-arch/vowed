/**
 * Frontend view models for the fixed-capacity, event-based rental model.
 * One package = one event booking. Capacity locks when the event is published.
 * Storage (GB) is an internal admin concept and must never be shown to couples or guests.
 */

export type PackageStatus = 'active' | 'hidden';

export interface ServicePackage {
  id: string;
  name: string;
  description: string;
  /** Price per event in sen (RM × 100). Sample values only in the mocks. */
  priceSen: number;
  /** Max guests who can join the event album. */
  guestCapacity: number;
  photosPerGuest: number;
  retentionMonths: number;
  features: PackageFeature[];
  themes: WeddingTheme[];
  /** Admin-only internal allocation. Never expose in couple/guest views. */
  internalStorageGb: number;
  recommendedFor: string;
  status: PackageStatus;
}

export type PackageFeature =
  | 'invitation'
  | 'qr'
  | 'camera'
  | 'wishes'
  | 'guestAlbum'
  | 'download';

export type WeddingTheme = 'glasshouse' | 'rose' | 'ivory';

/** draft → published (locked) → completed */
export type BookingStatus = 'draft' | 'published' | 'completed';

export interface EventBooking {
  id: string;
  customerId: string;
  eventName: string;
  eventDate: string;
  packageId: string;
  packageName: string;
  status: BookingStatus;
  expectedAttendance: number;
  guestCapacity: number;
  photosPerGuest: number;
  retentionMonths: number;
  /** Admin only. */
  internalStorageGb?: number;
  /** Admin only. */
  usedStorageGb?: number;
  publishedAt?: string;
}

export interface BookingRequest {
  eventType: string;
  eventDate: string;
  venue: string;
  expectedAttendance: number;
  featuresWanted: PackageFeature[];
  notes?: string;
}

export interface GuestUploadSummary {
  photosShared: number;
  guestsJoined: number;
  contributingGuests: number;
  wishes: number;
}

/** A booking can only be changed while it is a draft. */
export const isLocked = (b: Pick<EventBooking, 'status'>): boolean => b.status !== 'draft';

export const formatRm = (sen: number): string =>
  'RM ' + (sen / 100).toLocaleString('en-MY', { maximumFractionDigits: 0 });

/** Suggested internal allocation: every guest uses their full allowance at ~1.5 MB per photo. */
export const suggestedStorageGb = (guests: number, photos: number, mbPerPhoto = 1.5): number =>
  Math.ceil((guests * photos * mbPerPhoto) / 1000);
