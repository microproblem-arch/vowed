import { InjectionToken, inject } from '@angular/core';
import { WeddingEvent } from '../../core/models/wedding-event.model';
import { SupabaseGuestApi } from './supabase-guest-api.service';

/** An event as its guests see it. */
export interface GuestEvent extends Pick<
  WeddingEvent,
  | 'slug'
  | 'bride'
  | 'groom'
  | 'date'
  | 'startTime'
  | 'venueName'
  | 'venueAddress'
  | 'city'
  | 'welcomeMessage'
  | 'language'
  | 'theme'
> {
  /** The couple's own heading. Empty when they kept the standard one. */
  readonly heading: string;
  /** True once guests can no longer join, add photos or send wishes. */
  readonly sharingEnded: boolean;
  readonly acceptsWishes: boolean;
  /** A public sample. Nothing a guest does there leaves the browser. */
  readonly isSample: boolean;
}

export interface GuestIdentity {
  readonly name: string;
  readonly wishesSent: number;
}

export type GuestProblem =
  /** Unknown, unpublished, cancelled or expired. The backend deliberately does not say which. */
  | 'event-unavailable'
  /** The guest must join again. */
  | 'session-ended'
  | 'sharing-ended'
  | 'wishes-closed'
  | 'too-many'
  | 'invalid-input'
  /** No answer, or an unexpected one. Trying again may work. */
  | 'connection';

export type GuestResult<T = void> = { ok: true; value: T } | { ok: false; problem: GuestProblem };

/** The guest functions documented in supabase/README.md. The backend enforces every rule. */
export interface GuestApi {
  getInvitation(slug: string): Promise<GuestResult<GuestEvent>>;
  getIdentity(slug: string, token: string): Promise<GuestResult<GuestIdentity>>;
  /** Joins with a name, or changes the name of the guest who holds the token. */
  join(slug: string, token: string, name: string): Promise<GuestResult>;
  /** Sending the same wish again with the same ID stores it once. */
  sendWish(token: string, wishId: string, message: string): Promise<GuestResult>;
}

/** Real events. The demo build replaces it, because it has no backend. */
export const GUEST_API = new InjectionToken<GuestApi>('Guest API', {
  providedIn: 'root',
  factory: () => inject(SupabaseGuestApi),
});
