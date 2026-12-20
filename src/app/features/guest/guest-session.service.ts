import { Injectable, computed, inject, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language.service';
import { coupleNames, eventDate } from '../../core/models/wedding-event.model';
import { SessionPhoto } from '../../core/models/session-photo.model';
import { SessionAlbumService } from '../../core/services/session-album.service';
import { GUEST_API, GuestApi, GuestEvent, GuestIdentity, GuestResult } from './guest-api';
import { GuestTokenStore } from './guest-token.store';
import { SampleGuestApi } from './sample-guest-api.service';

/** Guest pages, by their path under `/e/:eventSlug`. The invitation is the event link itself. */
export type GuestPage =
  | ''
  | 'name'
  | 'home'
  | 'camera'
  | 'gallery'
  | 'upload'
  | 'album'
  | 'wish'
  | 'thanks'
  | 'limit-reached'
  | 'uploads-closed';

export interface QueuedPhoto {
  readonly image: Blob;
  readonly source: SessionPhoto['source'];
}

/** Photos stay in this browser until uploads are built. This keeps the preview manageable. */
const PHOTO_PREVIEW_LIMIT = 20;

/**
 * State for the guest journey of the open event.
 * Guests have no account. A secret kept in this browser identifies them, per event, and the backend
 * decides what they may do. Names and wishes are saved there. Photos are a preview: they stay in
 * this browser until uploads are built.
 */
@Injectable({ providedIn: 'root' })
export class GuestSessionService {
  private readonly api = inject(GUEST_API);
  private readonly samples = inject(SampleGuestApi);
  private readonly tokens = inject(GuestTokenStore);
  private readonly album = inject(SessionAlbumService);
  private readonly language = inject(LanguageService);

  private readonly openEvent = signal<GuestEvent | undefined>(undefined);
  private readonly guest = signal<GuestIdentity | undefined>(undefined);
  /** The last wish without a confirmed answer, so sending it again cannot store it twice. */
  private unconfirmedWish?: { readonly id: string; readonly message: string };

  /** Files picked from the phone gallery, waiting for selection on the gallery page. */
  readonly pickedFiles = signal<readonly File[]>([]);
  /** Photos captured or selected, waiting for the upload page. */
  readonly queue = signal<readonly QueuedPhoto[]>([]);

  readonly event = this.openEvent.asReadonly();
  readonly bride = computed(() => this.openEvent()?.bride ?? '');
  readonly groom = computed(() => this.openEvent()?.groom ?? '');
  readonly coupleNames = computed(() => {
    const event = this.openEvent();
    return event ? coupleNames(event) : '';
  });
  readonly date = computed(() => {
    const event = this.openEvent();
    return event ? eventDate(event) : new Date(Number.NaN);
  });
  readonly photosPerGuest = signal(PHOTO_PREVIEW_LIMIT).asReadonly();
  /** The text that explains where photos of this event go. */
  readonly photoNote = computed(() => (this.openEvent()?.isSample ? 'demoNote' : 'previewNote'));

  /** Empty until the guest has joined the open event. */
  readonly guestName = computed(() => this.guest()?.name ?? '');
  readonly wishesSent = computed(() => this.guest()?.wishesSent ?? 0);
  readonly photos = computed(() => {
    const slug = this.openEvent()?.slug;
    return this.album.photos().filter((photo) => photo.eventId === slug);
  });
  readonly photosUsed = computed(() => this.photos().length);
  readonly photosLeft = computed(() => Math.max(0, this.photosPerGuest() - this.photosUsed()));

  /** The page that replaces the camera when this guest can't add photos, or null if they can. */
  readonly blockedPage = computed<'uploads-closed' | 'limit-reached' | null>(() => {
    if (this.openEvent()?.sharingEnded) {
      return 'uploads-closed';
    }
    return this.photosLeft() === 0 ? 'limit-reached' : null;
  });

  /**
   * Opens the event behind a link and restores this browser's guest, if they joined it before.
   * When the guest cannot be checked the event stays closed, so nobody is asked to join twice.
   */
  async open(slug: string): Promise<GuestResult> {
    const api = this.apiFor(slug);
    const token = this.tokens.read(slug);
    const [invitation, identity] = await Promise.all([
      api.getInvitation(slug),
      token ? api.getIdentity(slug, token) : undefined,
    ]);
    if (!invitation.ok) {
      return invitation;
    }
    if (identity && !identity.ok) {
      if (identity.problem !== 'session-ended') {
        return identity;
      }
      this.tokens.remove(slug);
    }

    if (slug !== this.openEvent()?.slug) {
      this.pickedFiles.set([]);
      this.queue.set([]);
      this.unconfirmedWish = undefined;
    }
    this.openEvent.set(invitation.value);
    this.guest.set(identity?.ok ? identity.value : undefined);
    this.language.setDefault(invitation.value.language);
    return { ok: true, value: undefined };
  }

  /** Router commands for a guest page of the open event. */
  path(page: GuestPage): string[] {
    const slug = this.openEvent()?.slug ?? '';
    return page ? ['/e', slug, page] : ['/e', slug];
  }

  /** The camera, or the page that explains why photos can't be added. */
  photoPath(): string[] {
    return this.path(this.blockedPage() ?? 'camera');
  }

  /** Joins the open event, or changes the name of a guest who already joined. */
  async join(name: string): Promise<GuestResult> {
    const slug = this.openSlug();
    const trimmedName = name.trim();
    // Kept before the request, so trying again after a lost response finds the same guest.
    const token = this.tokens.read(slug) ?? this.tokens.create(slug);
    const result = await this.apiFor(slug).join(slug, token, trimmedName);
    if (result.ok) {
      this.guest.update((guest) => ({ name: trimmedName, wishesSent: guest?.wishesSent ?? 0 }));
    }
    return result;
  }

  async sendWish(message: string): Promise<GuestResult> {
    const slug = this.openSlug();
    const token = this.tokens.read(slug);
    if (!token) {
      return { ok: false, problem: 'session-ended' };
    }
    const trimmedMessage = message.trim();
    if (this.unconfirmedWish?.message !== trimmedMessage) {
      this.unconfirmedWish = { id: crypto.randomUUID(), message: trimmedMessage };
    }
    const result = await this.apiFor(slug).sendWish(token, this.unconfirmedWish.id, trimmedMessage);
    if (result.ok) {
      this.unconfirmedWish = undefined;
      this.guest.update((guest) => guest && { ...guest, wishesSent: guest.wishesSent + 1 });
    }
    return result;
  }

  /** Queues photos for upload, dropping any beyond the guest's remaining allowance. */
  enqueue(photos: readonly QueuedPhoto[]): void {
    const room = Math.max(0, this.photosLeft() - this.queue().length);
    this.queue.update((queue) => [...queue, ...photos.slice(0, room)]);
  }

  /** Stores one queued photo in this browser's album. Returns false when the limit is reached. */
  saveUploaded(photo: QueuedPhoto): boolean {
    return !!this.album.add(
      this.openSlug(),
      photo.image,
      this.guestName(),
      this.photosPerGuest(),
      photo.source,
    );
  }

  private apiFor(slug: string): GuestApi {
    return this.samples.has(slug) ? this.samples : this.api;
  }

  private openSlug(): string {
    const slug = this.openEvent()?.slug;
    if (!slug) {
      throw new Error('Open an event before acting as its guest.');
    }
    return slug;
  }
}
