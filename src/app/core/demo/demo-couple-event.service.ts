import { Injectable } from '@angular/core';
import type {
  CoupleEvent,
  CoupleEventResult,
  CoupleEventService,
  EventActivity,
  EventSetup,
  GuestWishPage,
} from '../../features/couple/couple-event.service';
import { ALL_PHOTO_FILTERS } from '../../features/guest/camera/camera-presets';
import { MOCK_WEDDING_EVENTS } from '../data/mock-events';
import { SAMPLE_GUEST_PHOTOS, SAMPLE_GUEST_WISHES } from './demo-couple-sample';

/** The public members of CoupleEventService, so the demo stand-in must keep the same contract. */
type CoupleEventApi = { [K in keyof CoupleEventService]: CoupleEventService[K] };

const SAMPLE = MOCK_WEDDING_EVENTS.find((event) => event.slug === 'sofea-irfan')!;

/** SAMPLE events of the demo couple. Changes last until the page is reloaded. */
@Injectable()
export class DemoCoupleEventService implements CoupleEventApi {
  private events: CoupleEvent[] = [
    {
      id: 'sample',
      slug: SAMPLE.slug,
      eventName: 'Sanding',
      eventDate: SAMPLE.date,
      stage: 'published',
      packageName: 'Classic',
      features: ['invitation', 'qr', 'camera', 'gallery_upload', 'wishes', 'guest_album'],
      themes: ['glasshouse', 'rose', 'ivory'],
      photoFilters: ALL_PHOTO_FILTERS,
      uploadsEndOn: '2027-09-19',
      retentionEndsOn: '2027-10-12',
      printedInvitations: 20,
      brideName: SAMPLE.bride,
      groomName: SAMPLE.groom,
      startTime: SAMPLE.startTime,
      venueName: SAMPLE.venueName,
      venueAddress: SAMPLE.venueAddress,
      city: SAMPLE.city,
      heading: '',
      welcomeMessage: SAMPLE.welcomeMessage,
      theme: SAMPLE.theme,
      decoration: 'arch',
      language: SAMPLE.language,
      uploadsEnabled: true,
      wishesEnabled: true,
    },
    {
      id: 'sample-draft',
      slug: null,
      eventName: 'Tandang',
      eventDate: '2027-09-19',
      stage: 'draft',
      packageName: 'Intimate',
      features: ['invitation', 'camera', 'wishes'],
      themes: ['ivory'],
      photoFilters: ['original', 'signature'],
      uploadsEndOn: '2027-09-22',
      retentionEndsOn: '2027-10-19',
      printedInvitations: 0,
      brideName: SAMPLE.bride,
      groomName: SAMPLE.groom,
      startTime: '',
      venueName: 'Dewan Komuniti',
      venueAddress: '',
      city: '',
      heading: '',
      welcomeMessage: '',
      theme: null,
      decoration: 'arch',
      language: 'ms',
      uploadsEnabled: true,
      wishesEnabled: true,
    },
  ];

  async listEvents(): Promise<CoupleEventResult<CoupleEvent[]>> {
    return { ok: true, value: this.events };
  }

  async save(
    id: string,
    changes: Partial<EventSetup> & { stage?: 'published'; slug?: string },
  ): Promise<CoupleEventResult<CoupleEvent>> {
    this.events = this.events.map((event) => (event.id === id ? { ...event, ...changes } : event));
    return { ok: true, value: this.events.find((event) => event.id === id)! };
  }

  /** Every demo link opens the sample invitation. */
  async publish(id: string): Promise<CoupleEventResult<string>> {
    await this.save(id, { stage: 'published', slug: SAMPLE.slug });
    return { ok: true, value: SAMPLE.slug };
  }

  async countActivity(): Promise<CoupleEventResult<EventActivity>> {
    const names = [...SAMPLE_GUEST_PHOTOS, ...SAMPLE_GUEST_WISHES].map((item) => item.guestName);
    return {
      ok: true,
      value: {
        guests: new Set(names).size,
        photos: SAMPLE_GUEST_PHOTOS.length,
        wishes: SAMPLE_GUEST_WISHES.length,
      },
    };
  }

  async listWishes(): Promise<CoupleEventResult<GuestWishPage>> {
    const sentAt = new Date().toISOString();
    const wishes = SAMPLE_GUEST_WISHES.map((wish, index) => ({
      ...wish,
      id: String(index),
      sentAt,
    }));
    return { ok: true, value: { wishes, hasMore: false } };
  }
}
