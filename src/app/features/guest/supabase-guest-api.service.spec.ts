import { TestBed } from '@angular/core/testing';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { PreparedPhoto } from './guest-api';
import { SEND_FILE } from './send-file';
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
  accepts_camera: true,
  accepts_gallery: false,
  photo_filters: ['original', 'cinema'],
};

const PHOTO: PreparedPhoto = {
  id: 'photo-id',
  source: 'camera',
  filter: 'cinema',
  image: new Blob(['image'], { type: 'image/jpeg' }),
  thumbnail: new Blob(['tn'], { type: 'image/jpeg' }),
};

describe('SupabaseGuestApi', () => {
  const answer = vi.fn<() => Promise<unknown>>();
  const rpc = vi.fn((_name: string, _parameters: object) => ({ abortSignal: answer }));
  const invoke = vi.fn<(name: string, options: { body: object }) => Promise<unknown>>();
  const sendFile = vi.fn<(url: string, file: Blob) => Promise<boolean>>();
  let api: SupabaseGuestApi;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.useFakeTimers({ toFake: ['Date'] });
    TestBed.configureTestingModule({
      providers: [
        { provide: SUPABASE_CLIENT, useValue: { rpc, functions: { invoke } } },
        { provide: SEND_FILE, useValue: sendFile },
      ],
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
        decoration: 'arch',
        welcomeMessage: 'Jemput datang',
        language: 'ms',
        theme: 'ivory',
        sharingEnded: false,
        acceptsWishes: true,
        acceptsCamera: true,
        acceptsGallery: false,
        photoFilters: ['original', 'cinema'],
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
    succeedWith([{ event_slug: 'first', guest_name: 'Aina', wishes_sent: 1, photos_shared: 4 }]);
    expect(await api.getIdentity('first', 'token')).toEqual({
      ok: true,
      value: { name: 'Aina', wishesSent: 1, photosShared: 4 },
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

  describe('photos', () => {
    const upload = () => api.uploadPhoto('token', PHOTO, () => undefined);
    const sentActions = () => invoke.mock.calls.map(([, { body }]) => body);
    const reservation = (changes = {}) => ({
      data: {
        status: 'reserved',
        original: { path: 'event/photo-id/original', token: 'a' },
        thumbnail: { path: 'event/photo-id/thumbnail', token: 'b' },
        ...changes,
      },
      error: null,
    });

    beforeEach(() => {
      invoke.mockReset();
      sendFile.mockReset().mockResolvedValue(true);
    });

    it('reserves, sends both files and confirms', async () => {
      invoke.mockResolvedValueOnce(reservation());
      invoke.mockResolvedValueOnce({ data: { status: 'uploaded' }, error: null });
      expect((await upload()).ok).toBe(true);

      expect(sentActions()).toEqual([
        {
          action: 'reserve',
          guest_token: 'token',
          media_id: 'photo-id',
          source: 'camera',
          photo_filter: 'cinema',
          mime_type: 'image/jpeg',
          size_bytes: 5,
          thumbnail_size_bytes: 2,
        },
        { action: 'confirm', guest_token: 'token', media_id: 'photo-id' },
      ]);
      const urls = sendFile.mock.calls.map(([url]) => new URL(url));
      expect(urls.map(({ pathname, search }) => pathname + search)).toEqual([
        '/storage/v1/object/upload/sign/event-photo/event/photo-id/thumbnail?token=b',
        '/storage/v1/object/upload/sign/event-photo/event/photo-id/original?token=a',
      ]);
    });

    it('sends only what is missing when a try is repeated', async () => {
      invoke.mockResolvedValueOnce(reservation({ thumbnail: null }));
      invoke.mockResolvedValueOnce({ data: { status: 'uploaded' }, error: null });
      expect((await upload()).ok).toBe(true);
      expect(sendFile).toHaveBeenCalledTimes(1);

      invoke.mockResolvedValueOnce({ data: { status: 'uploaded' }, error: null });
      expect((await upload()).ok).toBe(true);
      expect(sendFile).toHaveBeenCalledTimes(1);
    });

    it('does not confirm files that did not arrive', async () => {
      invoke.mockResolvedValueOnce(reservation());
      sendFile.mockResolvedValue(false);
      expect(await upload()).toEqual({ ok: false, problem: 'connection' });
      expect(invoke).toHaveBeenCalledTimes(1);
    });

    it.each([
      ['ALBUM_FULL', 'album-full'],
      ['UPLOADS_DISABLED', 'photos-closed'],
      ['NOT_IN_PACKAGE', 'photo-not-accepted'],
      ['GUEST_SESSION_INVALID', 'session-ended'],
      ['RESERVATION_EXPIRED', 'connection'],
      ['SERVER_ERROR', 'connection'],
    ])('maps %s to %s', async (code, problem) => {
      const error = new FunctionsHttpError(Response.json({ code }, { status: 409 }));
      invoke.mockResolvedValue({ data: null, error });
      expect(await upload()).toEqual({ ok: false, problem });
    });

    it('treats an answer from a gateway as a connection problem', async () => {
      const error = new FunctionsHttpError(new Response('<html>', { status: 502 }));
      invoke.mockResolvedValue({ data: null, error });
      expect(await upload()).toEqual({ ok: false, problem: 'connection' });
    });
  });
});
