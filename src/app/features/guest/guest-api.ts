import { InjectionToken, inject } from '@angular/core';
import { WeddingEvent } from '../../core/models/wedding-event.model';
import type { PhotoFilter } from './camera/camera-presets';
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
  /** plain: without the photo arch. */
  readonly decoration: 'arch' | 'plain';
  /** True once guests can no longer join, add photos or send wishes. */
  readonly sharingEnded: boolean;
  readonly acceptsWishes: boolean;
  readonly acceptsCamera: boolean;
  readonly acceptsGallery: boolean;
  /** The photo styles in the event's package. */
  readonly photoFilters: readonly PhotoFilter[];
  /** A public sample. Nothing a guest does there leaves the browser. */
  readonly isSample: boolean;
}

export interface GuestIdentity {
  readonly name: string;
  readonly wishesSent: number;
  readonly photosShared: number;
}

export type PhotoSource = 'camera' | 'gallery';

/** A photo ready to send. The same ID with the same files can be sent again safely. */
export interface PreparedPhoto {
  readonly id: string;
  readonly source: PhotoSource;
  readonly filter: PhotoFilter;
  readonly image: Blob;
  readonly thumbnail: Blob;
}

/** One of the guest's own photos. Its links work for an hour. */
export interface GuestPhoto {
  readonly id: string;
  readonly thumbnailUrl: string;
  readonly imageUrl: string;
  readonly sharedAt: Date;
}

export interface GuestPhotoPage {
  readonly photos: readonly GuestPhoto[];
  readonly hasMore: boolean;
}

export type GuestProblem =
  /** Unknown, unpublished, cancelled or expired. The backend deliberately does not say which. */
  | 'event-unavailable'
  /** The guest must join again. */
  | 'session-ended'
  | 'sharing-ended'
  | 'wishes-closed'
  /** The couple switched photo sharing off. */
  | 'photos-closed'
  | 'album-full'
  /** The browser cannot open the file. */
  | 'photo-unreadable'
  | 'photo-not-accepted'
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
  uploadPhoto(
    token: string,
    photo: PreparedPhoto,
    onProgress: (fraction: number) => void,
  ): Promise<GuestResult>;
  /** The guest's own photos, newest first, after the photo with the given ID. */
  listPhotos(token: string, afterId?: string): Promise<GuestResult<GuestPhotoPage>>;
}

/** Real events. The demo build replaces it, because it has no backend. */
export const GUEST_API = new InjectionToken<GuestApi>('Guest API', {
  providedIn: 'root',
  factory: () => inject(SupabaseGuestApi),
});
