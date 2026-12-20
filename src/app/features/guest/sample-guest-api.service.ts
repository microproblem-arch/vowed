import { Injectable, inject } from '@angular/core';
import { EventCatalogService } from '../../core/services/event-catalog.service';
import type { GuestApi, GuestEvent, GuestIdentity, GuestResult } from './guest-api';

/** The public sample events. Names and wishes last until the page is reloaded. */
@Injectable({ providedIn: 'root' })
export class SampleGuestApi implements GuestApi {
  private readonly catalog = inject(EventCatalogService);
  private readonly guests = new Map<string, GuestIdentity>();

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
        sharingEnded: event.uploadsClosed,
        acceptsWishes: !event.uploadsClosed,
        isSample: true,
      },
    };
  }

  async getIdentity(_slug: string, token: string): Promise<GuestResult<GuestIdentity>> {
    const guest = this.guests.get(token);
    return guest ? { ok: true, value: guest } : { ok: false, problem: 'session-ended' };
  }

  async join(_slug: string, token: string, name: string): Promise<GuestResult> {
    const wishesSent = this.guests.get(token)?.wishesSent ?? 0;
    this.guests.set(token, { name, wishesSent });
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
}
