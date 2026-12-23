import { Injectable, inject } from '@angular/core';
import { EventCatalogService } from '../../core/services/event-catalog.service';
import { ALL_PHOTO_FILTERS } from './camera/camera-presets';
import type {
  GuestApi,
  GuestEvent,
  GuestIdentity,
  GuestPhoto,
  GuestPhotoPage,
  GuestResult,
  PreparedPhoto,
} from './guest-api';

/** The public sample events. Names, wishes and photos last until the page is reloaded. */
@Injectable({ providedIn: 'root' })
export class SampleGuestApi implements GuestApi {
  private readonly catalog = inject(EventCatalogService);
  private readonly guests = new Map<string, GuestIdentity>();
  private readonly photos = new Map<string, readonly GuestPhoto[]>();

  has(slug: string): boolean {
    return !!this.catalog.findBySlug(slug);
  }

  async getInvitation(slug: string): Promise<GuestResult<GuestEvent>> {
    const event = this.catalog.findBySlug(slug);
    if (!event) {
      return { ok: false, problem: 'event-unavailable' };
    }
    return {
      ok: true,
      value: {
        ...event,
        heading: '',
        decoration: 'arch',
        sharingEnded: event.uploadsClosed,
        acceptsWishes: !event.uploadsClosed,
        acceptsCamera: !event.uploadsClosed,
        acceptsGallery: !event.uploadsClosed,
        photoFilters: ALL_PHOTO_FILTERS,
        isSample: true,
      },
    };
  }

  async getIdentity(_slug: string, token: string): Promise<GuestResult<GuestIdentity>> {
    const guest = this.guests.get(token);
    return guest ? { ok: true, value: guest } : { ok: false, problem: 'session-ended' };
  }

  async join(_slug: string, token: string, name: string): Promise<GuestResult> {
    const guest = this.guests.get(token) ?? { wishesSent: 0, photosShared: 0 };
    this.guests.set(token, { ...guest, name });
    return { ok: true, value: undefined };
  }

  async sendWish(token: string): Promise<GuestResult> {
    const guest = this.guests.get(token);
    if (!guest) {
      return { ok: false, problem: 'session-ended' };
    }
    this.guests.set(token, { ...guest, wishesSent: guest.wishesSent + 1 });
    return { ok: true, value: undefined };
  }

  async uploadPhoto(token: string, photo: PreparedPhoto): Promise<GuestResult> {
    const guest = this.guests.get(token);
    if (!guest) {
      return { ok: false, problem: 'session-ended' };
    }
    const shared: GuestPhoto = {
      id: photo.id,
      thumbnailUrl: URL.createObjectURL(photo.thumbnail),
      imageUrl: URL.createObjectURL(photo.image),
      sharedAt: new Date(),
    };
    this.photos.set(token, [shared, ...(this.photos.get(token) ?? [])]);
    this.guests.set(token, { ...guest, photosShared: guest.photosShared + 1 });
    return { ok: true, value: undefined };
  }

  async listPhotos(token: string): Promise<GuestResult<GuestPhotoPage>> {
    return { ok: true, value: { photos: this.photos.get(token) ?? [], hasMore: false } };
  }
}
