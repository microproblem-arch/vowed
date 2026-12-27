import { Injectable, computed, inject, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language.service';
import { coupleNames, eventDate } from '../../core/models/wedding-event.model';
import {
  GUEST_API,
  GuestApi,
  GuestEvent,
  GuestIdentity,
  GuestPhotoPage,
  GuestResult,
  PreparedPhoto,
} from './guest-api';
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
  | 'uploads-closed';

/**
 * Keeps the gallery page, which shows full-size previews, usable on a phone.
 * It limits one selection, not the guest: they can send as many batches as they like.
 */
export const MAX_PHOTOS_PER_PICK = 30;

/**
 * State for the guest journey of the open event.
 * Guests have no account. A secret kept in this browser identifies them, per event, and the backend
 * decides what they may do and keeps their name, wishes and photos.
 */
@Injectable({ providedIn: 'root' })
export class GuestSessionService {
  private readonly api = inject(GUEST_API);
  private readonly samples = inject(SampleGuestApi);
  private readonly tokens = inject(GuestTokenStore);
  private readonly language = inject(LanguageService);

  private readonly openEvent = signal<GuestEvent | undefined>(undefined);
  private readonly guest = signal<GuestIdentity | undefined>(undefined);
  /** The last wish without a confirmed answer, so sending it again cannot store it twice. */
  private unconfirmedWish?: { readonly id: string; readonly message: string };

  /** Every photo of the last pick, including those over the limit. */
  private readonly lastPick = signal<readonly File[]>([]);
  /** Files picked from the phone gallery, waiting for selection on the gallery page. */
  readonly pickedFiles = computed(() => this.lastPick().slice(0, MAX_PHOTOS_PER_PICK));
  /** Photos of the last pick that were left out, because of the limit for one selection. */
  readonly leftOutCount = computed(() => this.lastPick().length - this.pickedFiles().length);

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

  /** Empty until the guest has joined the open event. */
  readonly guestName = computed(() => this.guest()?.name ?? '');
  readonly wishesSent = computed(() => this.guest()?.wishesSent ?? 0);
  readonly photosShared = computed(() => this.guest()?.photosShared ?? 0);

  /** Where guests add photos to the open event, or the page that explains why they can't. */
  readonly photoPage = computed<'camera' | 'gallery' | 'uploads-closed'>(() => {
    const event = this.openEvent();
    if (event?.acceptsCamera) {
      return 'camera';
    }
    return event?.acceptsGallery ? 'gallery' : 'uploads-closed';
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
      this.clearPickedFiles();
      this.unconfirmedWish = undefined;
    }
    this.openEvent.set(invitation.value);
    this.guest.set(identity?.ok ? identity.value : undefined);
    this.language.setDefault(invitation.value.language);
    return { ok: true, value: undefined };
  }

  /** Keeps the photos chosen in the phone's own picker, for the gallery page. */
  pickFiles(files: FileList | null): void {
    // Some phones and Windows give a HEIC photo no type, so only known non-photos are left out.
    const photos = [...(files ?? [])].filter(({ type }) => !type || type.startsWith('image/'));
    this.lastPick.set(photos);
  }

  clearPickedFiles(): void {
    this.lastPick.set([]);
  }

  /** Router commands for a guest page of the open event. */
  path(page: GuestPage): string[] {
    const slug = this.openEvent()?.slug ?? '';
    return page ? ['/e', slug, page] : ['/e', slug];
  }

  photoPath(): string[] {
    return this.path(this.photoPage());
  }

  /** Joins the open event, or changes the name of a guest who already joined. */
  async join(name: string): Promise<GuestResult> {
    const slug = this.openSlug();
    const trimmedName = name.trim();
    // Kept before the request, so trying again after a lost response finds the same guest.
    const token = this.tokens.read(slug) ?? this.tokens.create(slug);
    const result = await this.apiFor(slug).join(slug, token, trimmedName);
    if (result.ok) {
      this.guest.update((guest) => ({
        ...(guest ?? { wishesSent: 0, photosShared: 0 }),
        name: trimmedName,
      }));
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

  /** Sends a photo to the event it was added to, even when the guest has since opened another. */
  async uploadPhoto(
    slug: string,
    photo: PreparedPhoto,
    onProgress: (fraction: number) => void,
  ): Promise<GuestResult> {
    const token = this.tokens.read(slug);
    if (!token) {
      return { ok: false, problem: 'session-ended' };
    }
    const result = await this.apiFor(slug).uploadPhoto(token, photo, onProgress);
    if (result.ok && slug === this.openEvent()?.slug) {
      this.guest.update((guest) => guest && { ...guest, photosShared: guest.photosShared + 1 });
    }
    return result;
  }

  async listPhotos(afterId?: string): Promise<GuestResult<GuestPhotoPage>> {
    const slug = this.openSlug();
    const token = this.tokens.read(slug);
    return token
      ? this.apiFor(slug).listPhotos(token, afterId)
      : { ok: false, problem: 'session-ended' };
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
