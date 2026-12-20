import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { LanguageService } from '../../core/i18n/language.service';
import { GUEST_API, GuestApi, GuestEvent } from './guest-api';
import { GuestSessionService, QueuedPhoto } from './guest-session.service';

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
  welcomeMessage: 'Welcome',
  language: 'ms',
  theme: 'ivory',
  sharingEnded: false,
  acceptsWishes: true,
  isSample: false,
};
const DONE = { ok: true, value: undefined } as const;
const TOKEN_KEY = 'vowed.guest.fixture';

function photos(count: number): QueuedPhoto[] {
  return Array.from({ length: count }, () => ({ image: new Blob(['x']), source: 'camera' }));
}

describe('GuestSessionService', () => {
  const api = {
    getInvitation: vi.fn<GuestApi['getInvitation']>(),
    getIdentity: vi.fn<GuestApi['getIdentity']>(),
    join: vi.fn<GuestApi['join']>(),
    sendWish: vi.fn<GuestApi['sendWish']>(),
  };

  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    // jsdom has no object URLs.
    URL.createObjectURL = vi.fn(() => 'blob:fixture');
    URL.revokeObjectURL = vi.fn();
    api.getInvitation.mockImplementation(async (slug) => ({ ok: true, value: { ...EVENT, slug } }));
    api.getIdentity.mockResolvedValue({ ok: true, value: { name: 'Aina', wishesSent: 2 } });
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

  it('queues no more photos than the guest has left', async () => {
    const session = await openSession();
    session.enqueue(photos(session.photosPerGuest() - 1));
    session.enqueue(photos(2));
    expect(session.queue()).toHaveLength(session.photosPerGuest());
  });

  it('sends the guest to the limit page once every photo is used', async () => {
    const session = await openSession();
    expect(session.photoPath()).toEqual(['/e', 'fixture', 'camera']);

    for (const photo of photos(session.photosPerGuest())) {
      expect(session.saveUploaded(photo)).toBe(true);
    }

    expect(session.photosLeft()).toBe(0);
    expect(session.saveUploaded(photos(1)[0])).toBe(false);
    expect(session.photoPath()).toEqual(['/e', 'fixture', 'limit-reached']);
  });

  it('sends the guest to the closed page when sharing has ended, even with photos left', async () => {
    api.getInvitation.mockResolvedValue({ ok: true, value: { ...EVENT, sharingEnded: true } });
    const session = await openSession();
    expect(session.photosLeft()).toBeGreaterThan(0);
    expect(session.blockedPage()).toBe('uploads-closed');
  });

  it('keeps sample events away from the backend', async () => {
    const session = await openSession('najwa-farhan');
    await session.join('Aina');
    await session.sendWish('Tahniah');
    await openSession('najwa-farhan');

    expect(session.guestName()).toBe('Aina');
    expect(session.wishesSent()).toBe(1);
    expect(session.event()?.isSample).toBe(true);
    for (const call of Object.values(api)) {
      expect(call).not.toHaveBeenCalled();
    }
  });
});
