import { TestBed } from '@angular/core/testing';
import { createClient } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { CoupleEventService } from './couple-event.service';

const row = {
  id: 'e1',
  slug: null,
  event_name: 'Sanding',
  event_date: '2090-09-12',
  status: 'draft',
  features: [],
  themes: ['ivory'],
  photo_filters: [],
  uploads_end_on: '2090-09-19',
  retention_ends_on: '2090-10-12',
  printed_invitations: 20,
  start_time: '11:00:00',
  bride_name: null,
};

describe('CoupleEventService', () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  let service: CoupleEventService;

  beforeEach(() => {
    fetch.mockReset();
    // The real client with a fake network, so the tests cover the requests PostgREST receives.
    const client = createClient('http://supabase.test', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT, useValue: client }] });
    service = TestBed.inject(CoupleEventService);
  });

  const respond = (status: number, body: unknown) =>
    fetch.mockResolvedValue(new Response(JSON.stringify(body), { status }));

  it.each([
    [{ status: 'draft' }, 'draft'],
    [{ status: 'published' }, 'published'],
    [{ status: 'cancelled' }, 'cancelled'],
    [{ status: 'published', retention_ends_on: '2020-01-01' }, 'ended'],
  ])('reads an event with %j as %s', async (changes, stage) => {
    respond(200, [{ ...row, ...changes }]);
    const result = await service.listEvents();
    expect(result.ok && result.value[0]).toMatchObject({
      stage,
      startTime: '11:00',
      printedInvitations: 20,
      brideName: '',
    });
  });

  it('saves only the given fields, trimmed, and empty text as missing', async () => {
    respond(200, [row]);
    await service.save('e1', { brideName: ' Sofea ', city: ' ', uploadsEnabled: false });
    const [url, request] = fetch.mock.calls[0];
    expect(String(url)).toContain('id=eq.e1');
    expect(JSON.parse(String(request?.body))).toEqual({
      bride_name: 'Sofea',
      city: null,
      uploads_enabled: false,
    });
  });

  it('reports an event that the row policy no longer lets the couple change', async () => {
    respond(200, []);
    expect(await service.save('e1', { city: 'Ipoh' })).toEqual({ ok: false, error: 'closed' });
  });

  it.each([
    [409, { details: 'EVENT_NOT_READY' }, 'not-ready'],
    [409, { details: 'UPLOAD_PERIOD_ENDED' }, 'too-late'],
    [409, { details: 'PUBLISHING_PAUSED' }, 'publishing-paused'],
    [409, { details: 'EVENT_CANCELLED' }, 'closed'],
    [404, { details: 'EVENT_NOT_FOUND' }, 'closed'],
    [400, { code: '23514' }, 'invalid-input'],
    [401, {}, 'signed-out'],
    [500, {}, 'unavailable'],
  ])('maps HTTP %s with %j to %s', async (status, body, error) => {
    respond(status, body);
    expect(await service.publish('e1')).toEqual({ ok: false, error });
  });
});
