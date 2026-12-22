import { TestBed } from '@angular/core/testing';
import { createClient } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { OwnBookingService } from './own-booking.service';

describe('OwnBookingService', () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  let service: OwnBookingService;

  beforeEach(() => {
    fetch.mockReset();
    const client = createClient('http://supabase.test', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT, useValue: client }] });
    service = TestBed.inject(OwnBookingService);
  });

  const respond = (status: number, body: unknown) =>
    fetch.mockResolvedValue(
      new Response(JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );

  it('sends only the booking when a payment starts', async () => {
    respond(200, { payment_id: 'pay1', checkout_url: '/test-bank/pay1' });
    expect(await service.start('r1')).toEqual({ ok: true, value: '/test-bank/pay1' });
    const [url, init] = fetch.mock.calls[0];
    expect(String(url)).toBe('http://supabase.test/functions/v1/payment');
    expect(JSON.parse(String(init?.body))).toEqual({ action: 'start', request_id: 'r1' });
  });

  it.each([
    [409, { code: '23505' }, 'duplicate'],
    [403, { code: '42501' }, 'not-accepted'],
    [400, { code: '23514' }, 'invalid-input'],
  ])('maps a refused booking with HTTP %s and %j to %s', async (status, body, error) => {
    const { auth } = TestBed.inject(SUPABASE_CLIENT);
    vi.spyOn(auth, 'getSession').mockResolvedValue({
      data: { session: { user: { id: 'c1' } } },
      error: null,
    } as Awaited<ReturnType<typeof auth.getSession>>);
    respond(status, body);
    const details = {
      eventName: 'Sanding',
      eventDate: '2090-09-12',
      venueName: 'Dewan',
      expectedAttendance: 300,
    };
    expect(await service.send(details, null)).toEqual({ ok: false, error });
    // No price or status is sent. The database sets both.
    expect(JSON.parse(String(fetch.mock.calls.at(-1)![1]?.body))).toEqual({
      customer_id: 'c1',
      event_name: 'Sanding',
      event_date: '2090-09-12',
      venue_name: 'Dewan',
      expected_attendance: 300,
      package_id: null,
    });
  });

  it.each([
    [401, 'UNAUTHENTICATED', 'signed-out'],
    [404, 'REQUEST_NOT_FOUND', 'not-found'],
    [409, 'REQUEST_NOT_APPROVED', 'not-approved'],
    [409, 'PAYMENT_PENDING', 'pending'],
    [503, 'ONLINE_PAYMENT_UNAVAILABLE', 'not-offered'],
    [500, 'SERVER_ERROR', 'unavailable'],
  ])('maps an HTTP %s with %s to %s', async (status, code, error) => {
    respond(status, { code, message: '' });
    expect(await service.simulate('pay1', 'succeeded')).toEqual({ ok: false, error });
  });
});
