import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { SupabaseGuestApi } from './supabase-guest-api.service';

const INVITATION = {
  event_name: 'Sanding',
  event_date: '2027-01-02',
  start_time: '11:30:00',
  venue_name: 'Dewan Seri',
  venue_address: null,
  city: null,
  bride_name: 'Sofea',
  groom_name: 'Irfan',
  heading: null,
  welcome_message: 'Jemput datang',
  theme: 'ivory',
  decoration: 'arch',
  language: 'ms',
  contributions_end_on: '2027-01-05',
  accepts_wishes: true,
};

describe('SupabaseGuestApi', () => {
  const answer = vi.fn<() => Promise<unknown>>();
  const rpc = vi.fn((_name: string, _parameters: object) => ({ abortSignal: answer }));
  let api: SupabaseGuestApi;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    TestBed.configureTestingModule({
      providers: [{ provide: SUPABASE_CLIENT, useValue: { rpc } }],
    });
    api = TestBed.inject(SupabaseGuestApi);
  });

  afterEach(() => vi.useRealTimers());

  const succeedWith = (data: unknown) => answer.mockResolvedValue({ data, error: null });
  const failWith = (error: { code: string; details: string }) =>
    answer.mockResolvedValue({ data: null, error });

  it('reads an invitation', async () => {
    vi.setSystemTime('2027-01-01T00:00:00Z');
    succeedWith([INVITATION]);
    const result = await api.getInvitation('sofea-irfan-1');

    expect(rpc).toHaveBeenCalledWith('get_invitation', { event_slug: 'sofea-irfan-1' });
    expect(result).toEqual({
      ok: true,
      value: {
        slug: 'sofea-irfan-1',
        bride: 'Sofea',
        groom: 'Irfan',
        date: '2027-01-02',
        startTime: '11:30',
        venueName: 'Dewan Seri',
        venueAddress: '',
        city: '',
        heading: '',
        welcomeMessage: 'Jemput datang',
        language: 'ms',
        theme: 'ivory',
        sharingEnded: false,
        acceptsWishes: true,
        isSample: false,
      },
    });
  });

  it.each([
    ['2027-01-05T15:59:00Z', false],
    ['2027-01-05T16:00:00Z', true],
  ])('ends sharing at midnight in Malaysia (%s)', async (now, sharingEnded) => {
    vi.setSystemTime(now);
    succeedWith([INVITATION]);
    expect(await api.getInvitation('sofea-irfan-1')).toMatchObject({ value: { sharingEnded } });
  });

  it('rejects a secret that belongs to another event', async () => {
    succeedWith([{ event_slug: 'first', guest_name: 'Aina', wishes_sent: 1 }]);
    expect(await api.getIdentity('first', 'token')).toEqual({
      ok: true,
      value: { name: 'Aina', wishesSent: 1 },
    });
    expect(await api.getIdentity('second', 'token')).toEqual({
      ok: false,
      problem: 'session-ended',
    });
  });

  it.each([
    ['PT404', 'EVENT_NOT_FOUND', 'event-unavailable'],
    ['PT401', 'GUEST_SESSION_INVALID', 'session-ended'],
    ['PT409', 'UPLOAD_PERIOD_ENDED', 'sharing-ended'],
    ['PT409', 'WISHES_DISABLED', 'wishes-closed'],
    ['PT403', 'NOT_IN_PACKAGE', 'wishes-closed'],
    ['PT429', 'TOO_MANY_WISHES', 'too-many'],
    ['22023', '', 'invalid-input'],
    ['', 'TypeError: Failed to fetch', 'connection'],
    ['PT409', 'SOMETHING_NEW', 'connection'],
  ])('maps %s %s to %s', async (code, details, problem) => {
    failWith({ code, details });
    expect(await api.sendWish('token', 'id', 'Tahniah')).toEqual({ ok: false, problem });
  });
});
