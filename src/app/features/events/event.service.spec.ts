import { TestBed } from '@angular/core/testing';
import { createClient } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { EVENT_PAGE_SIZE, EventService } from './event.service';

describe('EventService', () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  let service: EventService;

  beforeEach(() => {
    fetch.mockReset();
    // The real client with a fake network, so the tests cover the requests PostgREST receives.
    const client = createClient('http://supabase.test', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT, useValue: client }] });
    service = TestBed.inject(EventService);
  });

  const respond = (status: number, body: unknown) =>
    fetch.mockResolvedValue(new Response(JSON.stringify(body), { status }));
  const sentBody = () => JSON.parse(String(fetch.mock.calls[0][1]?.body));

  it('asks for one extra event to know whether a next page exists', async () => {
    const rows = Array.from({ length: EVENT_PAGE_SIZE + 1 }, (_, index) => ({ id: `e${index}` }));
    respond(200, rows);
    const result = await service.listEvents('current', 25);
    expect(sentBody()).toEqual({
      event_stage: 'current',
      page_limit: EVENT_PAGE_SIZE + 1,
      page_offset: 25,
    });
    expect(result.ok && result.value.events.length).toBe(EVENT_PAGE_SIZE);
    expect(result.ok && result.value.hasNextPage).toBe(true);
  });

  it('sends an extension as new totals with its reason', async () => {
    respond(200, null);
    await service.extend('e1', { uploadDays: 7, retentionDays: 60, storageGb: 40 }, 'More time');
    expect(sentBody()).toEqual({
      target_event_id: 'e1',
      change_reason: 'More time',
      new_upload_days: 7,
      new_retention_days: 60,
      new_storage_gb: 40,
    });
  });

  it.each([
    [409, { details: 'EVENT_CANCELLED' }, 'closed'],
    [409, { details: 'CUSTOMER_DEACTIVATED' }, 'customer-deactivated'],
    [409, { details: 'PAYMENT_ALREADY_RECORDED' }, 'payment-recorded'],
    [409, { details: 'BOOKING_REFERENCE_GIVEN' }, 'booking-reference-given'],
    [409, { details: 'SOMETHING_NEW' }, 'unavailable'],
    [403, { code: '42501' }, 'forbidden'],
    [401, {}, 'signed-out'],
    [400, { code: '23514' }, 'invalid-input'],
  ])('maps HTTP %s with %j to %s', async (status, body, error) => {
    respond(status, body);
    expect(await service.cancel('e1', 'Stop')).toEqual({ ok: false, error });
  });

  it('treats a malformed link as a missing event', async () => {
    respond(400, { code: '22P02' });
    expect(await service.getEvent('nonsense')).toEqual({ ok: false, error: 'not-found' });
  });
});
