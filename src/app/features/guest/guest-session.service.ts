import { Injectable, computed, inject, signal } from '@angular/core';
import { LanguageService } from '../../core/i18n/language.service';
import { WeddingEvent, coupleNames, eventDate } from '../../core/models/wedding-event.model';
import { SessionPhoto } from '../../core/models/session-photo.model';
import { EventCatalogService } from '../../core/services/event-catalog.service';
import { SessionAlbumService } from '../../core/services/session-album.service';
import { SessionWishService } from '../../core/services/session-wish.service';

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

/**
 * State for the guest journey of the open event.
 * Guests have no account: they are identified by the name they type, per event, for this visit.
 * Photos and wishes are held in this browser only until uploads are wired to Supabase.
 * The photo limit and closed uploads are checked here for usability only; the backend must
 * enforce both when uploads are built.
 */
@Injectable({ providedIn: 'root' })
export class GuestSessionService {
  private readonly catalog = inject(EventCatalogService);
  private readonly album = inject(SessionAlbumService);
  private readonly wishes = inject(SessionWishService);
  private readonly language = inject(LanguageService);

  private readonly openEvent = signal<WeddingEvent | undefined>(undefined);
  private readonly namesByEvent = signal<Readonly<Record<string, string>>>({});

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
  readonly photosPerGuest = computed(() => this.openEvent()?.guestPhotoLimit ?? 0);

  readonly guestName = computed(() => {
    const event = this.openEvent();
    return event ? (this.namesByEvent()[event.id] ?? '') : '';
  });
  readonly photos = computed(() => {
    const eventId = this.openEvent()?.id;
    return this.album.photos().filter((photo) => photo.eventId === eventId);
  });
  readonly photosUsed = computed(() => this.photos().length);
  readonly photosLeft = computed(() => Math.max(0, this.photosPerGuest() - this.photosUsed()));
  readonly wishesSent = computed(() => {
    const eventId = this.openEvent()?.id;
    return this.wishes.wishes().filter((wish) => wish.eventId === eventId).length;
  });

  /** The page that replaces the camera when this guest can't add photos, or null if they can. */
  readonly blockedPage = computed<'uploads-closed' | 'limit-reached' | null>(() => {
    if (this.openEvent()?.uploadsClosed) {
      return 'uploads-closed';
    }
    return this.photosLeft() === 0 ? 'limit-reached' : null;
  });

  /** Opens the published event for a link, or returns undefined when there is none. */
  open(slug: string | null): WeddingEvent | undefined {
    const event = this.catalog.findBySlug(slug);
    if (event?.id !== this.openEvent()?.id) {
      this.pickedFiles.set([]);
      this.queue.set([]);
    }
    this.openEvent.set(event);
    if (event) {
      this.language.setDefault(event.language);
    }
    return event;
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

  setName(name: string): void {
    const event = this.openEvent();
    if (event) {
      this.namesByEvent.update((names) => ({ ...names, [event.id]: name.trim() }));
    }
  }

  /** Queues photos for upload, dropping any beyond the guest's remaining allowance. */
  enqueue(photos: readonly QueuedPhoto[]): void {
    const room = Math.max(0, this.photosLeft() - this.queue().length);
    this.queue.update((queue) => [...queue, ...photos.slice(0, room)]);
  }

  /** Stores one queued photo in this browser's album. Returns false when the limit is reached. */
  saveUploaded(photo: QueuedPhoto): boolean {
    const event = this.openEvent();
    if (!event) {
      return false;
    }
    return !!this.album.add(
      event.id,
      photo.image,
      this.guestName(),
      event.guestPhotoLimit,
      photo.source,
    );
  }

  sendWish(message: string): void {
    const event = this.openEvent();
    if (event) {
      this.wishes.add(event.id, this.guestName(), message.trim());
    }
  }
}
