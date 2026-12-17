/**
 * SAMPLE DATA ONLY for the Couple portal until it reads the signed-in customer's events.
 * Every page that shows these values carries a "Sample" badge. Replace this file with data from
 * the event backend and keep the shapes as the view contract.
 */
import { MOCK_WEDDING_EVENTS } from '../../core/data/mock-events';
import { SAMPLE_BOOKINGS } from '../../core/data/sample-bookings';
import { EventBooking } from '../../core/models/booking.model';
import { WeddingEvent } from '../../core/models/wedding-event.model';

export interface SetupStep {
  label: string;
  done: boolean;
  detail: string;
}

export interface Milestone {
  title: string;
  detail: string;
  done: boolean;
}

export interface ActivityItem {
  guestName: string;
  kind: 'photos' | 'wish';
  /** Photo count for `photos`, or a short preview for `wish`. */
  detail: string;
  time: string;
  photos: string[];
}

export interface GuestPhoto {
  src: string;
  alt: string;
  guestName: string;
  style: string;
  time: string;
}

export interface GuestWish {
  guestName: string;
  message: string;
  time: string;
}

export interface CoupleEvent {
  event: WeddingEvent;
  booking: EventBooking;
}

const PHOTOS = {
  a: {
    src: '/images/vowed/sample-photo-a.webp',
    alt: 'Bride and friends in white hijab laughing together under a floral arch',
  },
  b: {
    src: '/images/vowed/sample-photo-b.webp',
    alt: 'Bride speaking into a microphone as her friends laugh',
  },
  c: {
    src: '/images/vowed/sample-photo-c.webp',
    alt: 'Bride cutting the wedding cake with cheering friends',
  },
  d: {
    src: '/images/vowed/sample-photo-d.webp',
    alt: 'Groom seated in white baju Melayu with smiling friends around him',
  },
};

/** The events on the customer's account. The first one is selected. */
export const SAMPLE_COUPLE_EVENTS: readonly CoupleEvent[] = [
  { event: findEvent('sofea-irfan'), booking: SAMPLE_BOOKINGS[1] },
  {
    event: { ...findEvent('sofea-irfan'), id: 'evt_sofea_irfan_tandang', status: 'draft' },
    booking: SAMPLE_BOOKINGS[2],
  },
];

export const SELECTED_EVENT = SAMPLE_COUPLE_EVENTS[0];

export const SAMPLE_COUPLE_DASHBOARD = {
  stats: { photos: 342, contributingGuests: 57, wishes: 86, guestsJoined: 190 },
  setup: [
    { label: 'Event details', done: true, detail: 'Done' },
    { label: 'Choose a theme', done: true, detail: 'Ivory' },
    { label: 'Write the welcome message', done: true, detail: 'Done' },
    { label: 'Publish invitation', done: true, detail: 'Done' },
    { label: 'Print the QR card for each table', done: false, detail: 'Download QR' },
  ] satisfies SetupStep[],
  milestones: [
    { title: 'Event setup complete', detail: '[Date]', done: true },
    { title: 'Invitation published', detail: '[Date]', done: true },
    { title: 'Wedding day', detail: '', done: false },
    { title: 'Download your memories', detail: 'Before [retention end date]', done: false },
  ] satisfies Milestone[],
  latestPhotos: [PHOTOS.a, PHOTOS.d, PHOTOS.b, PHOTOS.c, PHOTOS.b],
  activity: [
    {
      guestName: 'Aisyah',
      kind: 'photos',
      detail: '3',
      time: '12 min ago',
      photos: [PHOTOS.a.src, PHOTOS.c.src, PHOTOS.d.src],
    },
    {
      guestName: 'Hakim',
      kind: 'wish',
      detail: 'Selamat pengantin baru! Semoga berkekalan hingga ke Jannah.',
      time: '1 h ago',
      photos: [],
    },
  ] satisfies ActivityItem[],
};

export const SAMPLE_GUEST_PHOTOS: readonly GuestPhoto[] = [
  { ...PHOTOS.a, guestName: 'Aisyah', style: 'Natural', time: '12 min ago' },
  { ...PHOTOS.c, guestName: 'Aisyah', style: 'Warm film', time: '12 min ago' },
  { ...PHOTOS.d, guestName: 'Hakim', style: 'Natural', time: '40 min ago' },
  { ...PHOTOS.b, guestName: 'Mei Ling', style: 'Black & white', time: '1 h ago' },
  { ...PHOTOS.a, guestName: 'Danial', style: 'Soft glow', time: '2 h ago' },
  { ...PHOTOS.c, guestName: 'Nurul', style: 'Natural', time: '2 h ago' },
  { ...PHOTOS.b, guestName: 'Arif', style: 'Warm film', time: '3 h ago' },
  { ...PHOTOS.d, guestName: 'Siti', style: 'Natural', time: '3 h ago' },
];

export const SAMPLE_GUEST_WISHES: readonly GuestWish[] = [
  {
    guestName: 'Hakim',
    message: 'Selamat pengantin baru! Semoga berkekalan hingga ke Jannah.',
    time: '1 h ago',
  },
  {
    guestName: 'Mei Ling',
    message: 'Congratulations, both of you! Thank you for letting us share this beautiful day.',
    time: '2 h ago',
  },
  {
    guestName: 'Mak Long',
    message: 'Semoga dikurniakan zuriat yang soleh dan solehah. Doa Mak Long sentiasa bersama.',
    time: '3 h ago',
  },
  {
    guestName: 'Danial',
    message: 'Barakallahu lakuma. See you both at the next kenduri!',
    time: 'Yesterday',
  },
];

function findEvent(slug: string): WeddingEvent {
  const event = MOCK_WEDDING_EVENTS.find((candidate) => candidate.slug === slug);
  if (!event) {
    throw new Error(`Sample event "${slug}" is missing from the mock events.`);
  }
  return event;
}
