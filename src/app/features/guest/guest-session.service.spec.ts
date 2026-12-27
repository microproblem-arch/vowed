import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { LanguageService } from '../../core/i18n/language.service';
import { GUEST_API, GuestApi, GuestEvent, PreparedPhoto } from './guest-api';
import { GuestSessionService, MAX_PHOTOS_PER_PICK } from './guest-session.service';

const EVENT: GuestEvent = {
  slug: 'fixture',
  bride: 'Bride',
  groom: 'Groom',
  date: '2027-01-02',
  startTime: '11:00',
  venueName: 'Venue',
  venueAddress: 'Address',
  city: 'City',
  heading: '',
  decoration: 'arch',
  welcomeMessage: 'Welcome',
  language: 'ms',
  theme: 'ivory',
  sharingEnded: false,
  acceptsWishes: true,
  acceptsCamera: true,
  acceptsGallery: true,
  photoFilters: ['original'],
  isSample: false,
};
const DONE = { ok: true, value: undefined } as const;
const TOKEN_KEY = 'vowed.guest.fixture';

const PHOTO: PreparedPhoto = {
  id: 'photo-id',
  source: 'camera',
  filter: 'original',
  image: new Blob(['x']),
  thumbnail: new Blob(['x']),
};
const ignoreProgress = () => undefined;

describe('GuestSessionService', () => {
  const api = {
    getInvitation: vi.fn<GuestApi['getInvitation']>(),
    getIdentity: vi.fn<GuestApi['getIdentity']>(),
    join: vi.fn<GuestApi['join']>(),
    sendWish: vi.fn<GuestApi['sendWish']>(),
    uploadPhoto: vi.fn<GuestApi['uploadPhoto']>(),
    listPhotos: vi.fn<GuestApi['listPhotos']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    // jsdom has no object URLs.
    URL.createObjectURL = vi.fn(() => 'blob:fixture');
    URL.revokeObjectURL = vi.fn();
    api.getInvitation.mockImplementation(async (slug) => ({ ok: true, value: { ...EVENT, slug } }));
    api.getIdentity.mockResolvedValue({
      ok: true,
      value: { name: 'Aina', wishesSent: 2, photosShared: 3 },
    });
    api.uploadPhoto.mockResolvedValue(DONE);
    api.join.mockResolvedValue(DONE);
    api.sendWish.mockResolvedValue(DONE);
    TestBed.configureTestingModule({ providers: [{ provide: GUEST_API, useValue: api }] });
  });

  async function openSession(slug = 'fixture'): Promise<GuestSessionService> {
    const session = TestBed.inject(GuestSessionService);
    expect(await session.open(slug)).toEqual(DONE);
    return session;
  }

  it('reports an unavailable event', async () => {
    api.getInvitation.mockResolvedValue({ ok: false, problem: 'event-unavailable' });
    const session = TestBed.inject(GuestSessionService);
    expect(await session.open('missing')).toEqual({ ok: false, problem: 'event-unavailable' });
    expect(session.event()).toBeUndefined();
  });

  it('uses the event language as the default display language', async () => {
    await openSession();
    expect(TestBed.inject(LanguageService).current()).toBe('ms');
  });

  it('builds guest paths under the event link', async () => {
    const session = await openSession();
    expect(session.path('')).toEqual(['/e', 'fixture']);
    expect(session.path('album')).toEqual(['/e', 'fixture', 'album']);
  });

  it('joins with a trimmed name and a new 256-bit secret', async () => {
    const session = await openSession();
    expect(api.getIdentity).not.toHaveBeenCalled();
    expect(session.guestName()).toBe('');

    await session.join('  Aina  ');
    const token = localStorage.getItem(TOKEN_KEY);
    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(api.join).toHaveBeenCalledWith('fixture', token, 'Aina');
    expect(session.guestName()).toBe('Aina');
  });

  it('uses the same secret when a join is retried, and another for each event', async () => {
    const session = await openSession();
    api.join.mockResolvedValueOnce({ ok: false, problem: 'connection' });
    await session.join('Aina');
    expect(session.guestName()).toBe('');
    await session.join('Aina');
    expect(api.join.mock.calls[1][1]).toBe(api.join.mock.calls[0][1]);

    await openSession('other');
    expect(session.guestName()).toBe('');
    await session.join('Aina');
    expect(api.join.mock.calls[2][1]).not.toBe(api.join.mock.calls[0][1]);
  });

  it('restores a guest who joined before', async () => {
    localStorage.setItem(TOKEN_KEY, 'saved');
    const session = await openSession();
    expect(api.getIdentity).toHaveBeenCalledWith('fixture', 'saved');
    expect(session.guestName()).toBe('Aina');
    expect(session.wishesSent()).toBe(2);
    expect(session.photosShared()).toBe(3);
  });

  it('forgets a secret the backend no longer accepts', async () => {
    localStorage.setItem(TOKEN_KEY, 'old');
    api.getIdentity.mockResolvedValue({ ok: false, problem: 'session-ended' });
    const session = await openSession();
    expect(session.guestName()).toBe('');
    expect(localStorage.getItem(TOKEN_KEY)).toBeNull();
  });

  it('keeps the secret when the guest cannot be checked', async () => {
    localStorage.setItem(TOKEN_KEY, 'saved');
    api.getIdentity.mockResolvedValue({ ok: false, problem: 'connection' });
    const result = await TestBed.inject(GuestSessionService).open('fixture');
    expect(result).toEqual({ ok: false, problem: 'connection' });
    expect(localStorage.getItem(TOKEN_KEY)).toBe('saved');
  });

  it('keeps the guest for this visit when the browser blocks storage', async () => {
    const blocked = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const session = await openSession();
    await session.join('Aina');
    blocked.mockRestore();
    expect((await session.sendWish('Tahniah')).ok).toBe(true);
    expect(api.sendWish.mock.calls[0][0]).toBe(api.join.mock.calls[0][1]);
  });

  it('retries an unconfirmed wish with the same ID, and gives a changed wish a new one', async () => {
    const session = await openSession();
    await session.join('Aina');
    api.sendWish.mockResolvedValueOnce({ ok: false, problem: 'connection' });
    await session.sendWish('  Tahniah ');
    expect(session.wishesSent()).toBe(0);
    await session.sendWish('Tahniah');
    await session.sendWish('Tahniah');
    await session.sendWish('Selamat');

    const [failed, retried, repeated, changed] = api.sendWish.mock.calls.map((call) => call[1]);
    expect(retried).toBe(failed);
    expect(new Set([retried, repeated, changed]).size).toBe(3);
    expect(api.sendWish.mock.calls[0][2]).toBe('Tahniah');
    expect(session.wishesSent()).toBe(3);
  });

  it('sends a photo to the event it was added to, and counts it there', async () => {
    const session = await openSession();
    await session.join('Aina');
    expect(await session.uploadPhoto('fixture', PHOTO, ignoreProgress)).toEqual(DONE);
    expect(session.photosShared()).toBe(1);

    await openSession('other');
    await session.join('Aina');
    await session.uploadPhoto('fixture', PHOTO, ignoreProgress);
    expect(api.uploadPhoto.mock.calls[1][0]).toBe(api.uploadPhoto.mock.calls[0][0]);
    expect(session.photosShared()).toBe(0);
  });

  it.each([
    [{}, 'camera'],
    [{ acceptsCamera: false }, 'gallery'],
    [{ acceptsCamera: false, acceptsGallery: false }, 'uploads-closed'],
  ])('opens the page for what the event accepts (%o)', async (changes, page) => {
    api.getInvitation.mockResolvedValue({ ok: true, value: { ...EVENT, ...changes } });
    const session = await openSession();
    expect(session.photoPage()).toBe(page);
  });

  it('keeps photos from the picker, including those without a type', async () => {
    const session = await openSession();
    const file = (name: string, type: string) => new File(['x'], name, { type });
    const pick = (files: File[]) => session.pickFiles(files as unknown as FileList);
    pick([file('a.jpg', 'image/jpeg'), file('b.heic', ''), file('c.mp4', 'video/mp4')]);
    expect(session.pickedFiles().map(({ name }) => name)).toEqual(['a.jpg', 'b.heic']);
    expect(session.leftOutCount()).toBe(0);

    pick(Array.from({ length: MAX_PHOTOS_PER_PICK + 1 }, () => file('a.jpg', 'image/jpeg')));
    expect(session.pickedFiles()).toHaveLength(MAX_PHOTOS_PER_PICK);
    expect(session.leftOutCount()).toBe(1);

    await openSession('another-event');
    expect(session.pickedFiles()).toEqual([]);
    expect(session.leftOutCount()).toBe(0);
  });

  it('keeps sample events away from the backend', async () => {
    const session = await openSession('najwa-farhan');
    await session.join('Aina');
    await session.sendWish('Tahniah');
    await session.uploadPhoto('najwa-farhan', PHOTO, ignoreProgress);
    await openSession('najwa-farhan');

    expect(session.photosShared()).toBe(1);
    expect(await session.listPhotos()).toMatchObject({ value: { photos: [{ id: 'photo-id' }] } });
    expect(session.guestName()).toBe('Aina');
    expect(session.wishesSent()).toBe(1);
    expect(session.event()?.isSample).toBe(true);
    for (const call of Object.values(api)) {
      expect(call).not.toHaveBeenCalled();
    }
  });
});
