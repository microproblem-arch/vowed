/**
 * Frontend view models for the fixed-capacity, event-based package model.
 * One package covers one event booking, and its capacity locks when the event is published.
 * Storage (GB) is an internal Admin figure and must never be shown to couples or guests.
 *
 * Package pricing and entitlement rules are still open business decisions (PROJECT_CONTEXT.md),
 * so these shapes may change when the backend contract is designed.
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
  return 'RM ' + (sen / 100).toLocaleString('en-MY', { maximumFractionDigits: 0 });
}

/** Estimated size of one guest photo, used only to suggest an internal allocation. */
const ESTIMATED_MB_PER_PHOTO = 1.5;

/** Suggested allocation when every guest uses their full photo allowance. */
export function suggestedStorageGb(guests: number, photosPerGuest: number): number {
  return Math.ceil((guests * photosPerGuest * ESTIMATED_MB_PER_PHOTO) / 1000);
}
