/**
 * Frontend view models for the fixed-capacity, event-based package model.
 * One package covers one event booking, and its capacity locks when the event is published.
 * Storage (GB) is an internal Admin figure and must never be shown to couples or guests.
 *
 * Used by the booking, storage and couple screens that still show sample data. The real package model
 * is in features/packages/package.service.ts.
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

export interface GuestUploadSummary {
  photosShared: number;
  guestsJoined: number;
  contributingGuests: number;
  wishes: number;
}

/** A booking's package and allocation can change only while it is a draft. */
export function isLocked(booking: Pick<EventBooking, 'status'>): boolean {
  return booking.status !== 'draft';
}

export function formatRm(sen: number): string {
  const decimals = sen % 100 === 0 ? 0 : 2;
  const amount = (sen / 100).toLocaleString('en-MY', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
  return `RM ${amount}`;
}
