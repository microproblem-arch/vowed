/** SAMPLE photos and wishes for the Couple portal of the client demo. */
export interface SamplePhoto {
  src: string;
  alt: string;
  guestName: string;
}

export interface SampleWish {
  guestName: string;
  message: string;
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

export const SAMPLE_GUEST_PHOTOS: readonly SamplePhoto[] = [
  { ...PHOTOS.a, guestName: 'Aisyah' },
  { ...PHOTOS.c, guestName: 'Aisyah' },
  { ...PHOTOS.d, guestName: 'Hakim' },
  { ...PHOTOS.b, guestName: 'Mei Ling' },
  { ...PHOTOS.a, guestName: 'Danial' },
  { ...PHOTOS.c, guestName: 'Nurul' },
  { ...PHOTOS.b, guestName: 'Arif' },
  { ...PHOTOS.d, guestName: 'Siti' },
];

export const SAMPLE_GUEST_WISHES: readonly SampleWish[] = [
  {
    guestName: 'Hakim',
    message: 'Selamat pengantin baru! Semoga berkekalan hingga ke Jannah.',
  },
  {
    guestName: 'Mei Ling',
    message: 'Congratulations, both of you! Thank you for letting us share this beautiful day.',
  },
  {
    guestName: 'Mak Long',
    message: 'Semoga dikurniakan zuriat yang soleh dan solehah. Doa Mak Long sentiasa bersama.',
  },
  {
    guestName: 'Danial',
    message: 'Barakallahu lakuma. See you both at the next kenduri!',
  },
];
