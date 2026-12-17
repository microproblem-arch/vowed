import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { LanguageService } from '../../core/i18n/language.service';
import { WeddingEvent } from '../../core/models/wedding-event.model';
import { EventCatalogService } from '../../core/services/event-catalog.service';
import { GuestSessionService, QueuedPhoto } from './guest-session.service';

const EVENT: WeddingEvent = {
  id: 'evt_fixture',
  slug: 'fixture',
  bride: 'Bride',
  groom: 'Groom',
  date: '2027-01-02',
  startTime: '11:00',
  venueName: 'Venue',
  venueAddress: 'Address',
  city: 'City',
  welcomeMessage: 'Welcome',
  guestPhotoLimit: 3,
  uploadsClosed: false,
  language: 'ms',
  theme: 'ivory',
  status: 'published',
};

function photos(count: number): QueuedPhoto[] {
  return Array.from({ length: count }, () => ({ image: new Blob(['x']), source: 'camera' }));
}

describe('GuestSessionService', () => {
  let events: WeddingEvent[];

  beforeEach(() => {
    events = [EVENT];
    localStorage.clear();
    // jsdom has no object URLs.
    URL.createObjectURL = vi.fn(() => 'blob:fixture');
    URL.revokeObjectURL = vi.fn();
    TestBed.configureTestingModule({
      providers: [
        {
          provide: EventCatalogService,
          useValue: { findBySlug: (slug: string) => events.find((event) => event.slug === slug) },
        },
      ],
    });
  });

  function openSession(): GuestSessionService {
    const session = TestBed.inject(GuestSessionService);
    session.open('fixture');
    return session;
  }

  it('returns undefined for an unknown event link', () => {
    expect(TestBed.inject(GuestSessionService).open('missing')).toBeUndefined();
  });

  it('uses the event language as the default display language', () => {
    openSession();
    expect(TestBed.inject(LanguageService).current()).toBe('ms');
  });

  it('builds guest paths under the event link', () => {
    const session = openSession();
    expect(session.path('')).toEqual(['/e', 'fixture']);
    expect(session.path('album')).toEqual(['/e', 'fixture', 'album']);
  });

  it('keeps a trimmed guest name per event', () => {
    const session = openSession();
    session.setName('  Aina  ');
    expect(session.guestName()).toBe('Aina');

    events.push({ ...EVENT, id: 'evt_other', slug: 'other' });
    session.open('other');
    expect(session.guestName()).toBe('');
  });

  it('queues no more photos than the guest has left', () => {
    const session = openSession();
    session.enqueue(photos(2));
    session.enqueue(photos(2));
    expect(session.queue()).toHaveLength(EVENT.guestPhotoLimit);
  });

  it('sends the guest to the limit page once every photo is used', () => {
    const session = openSession();
    session.setName('Aina');
    expect(session.photoPath()).toEqual(['/e', 'fixture', 'camera']);

    for (const photo of photos(EVENT.guestPhotoLimit)) {
      expect(session.saveUploaded(photo)).toBe(true);
    }

    expect(session.photosLeft()).toBe(0);
    expect(session.saveUploaded(photos(1)[0])).toBe(false);
    expect(session.photoPath()).toEqual(['/e', 'fixture', 'limit-reached']);
  });

  it('sends the guest to the closed page when the event is full, even with photos left', () => {
    events = [{ ...EVENT, uploadsClosed: true }];
    const session = openSession();
    expect(session.photosLeft()).toBe(EVENT.guestPhotoLimit);
    expect(session.blockedPage()).toBe('uploads-closed');
  });

  it('counts the wishes sent for the open event', () => {
    const session = openSession();
    session.setName('Aina');
    session.sendWish('  Selamat pengantin baru  ');
    expect(session.wishesSent()).toBe(1);
  });
});
