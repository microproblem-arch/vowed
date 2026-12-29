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

  const booking = {
    eventName: 'Sanding',
    eventDate: '2090-09-12',
    venueName: 'Dewan',
    expectedAttendance: 300,
    contactPhone: '60123456789',
    packageId: 'p1',
    addons: [
      {
        addonId: 'a1',
        groupId: null,
        name: 'Printed QR',
        unitPriceSen: 200,
        quantity: 5,
        totalSen: 1000,
      },
    ],
    totalSen: 8900,
  };

  it('reads the reference of each booking', async () => {
    const row = {
      id: 'r1',
      reference: 'VWD-2026-000123',
      event_name: 'Sanding',
      event_date: '2090-09-12',
      venue_name: 'Dewan',
      status: 'approved',
      package_name: 'Signature',
      price_sen: 7900,
      addons: [],
      total_sen: 7900,
    };
    respond(200, [row]);
    const result = await service.listBookings();
    expect(result.ok && result.value).toMatchObject([{ id: 'r1', reference: 'VWD-2026-000123' }]);
  });

  it('names the options of a service with the service', async () => {
    const row = { id: 'a1', description: '', unit_price_sen: 200, max_quantity: 1 };
    const none = { group_id: null, group_name: null, group_description: null };
    respond(200, [
      { ...row, name: '50 servings', group_id: 'g1', group_name: 'Booth', group_description: 'X' },
      { ...row, name: 'Sign', ...none },
    ]);
    const result = await service.listAddons();
    expect(result.ok && result.value).toMatchObject([
      { group: { id: 'g1', name: 'Booth', description: 'X' }, lineName: 'Booth: 50 servings' },
      { group: null, lineName: 'Sign' },
    ]);
  });

  it('returns the ID of the saved booking', async () => {
    respond(200, 'r1');
    expect(await service.send(booking)).toEqual({ ok: true, value: 'r1' });
  });

  it.each([
    [409, { code: '23505' }, 'duplicate'],
    [403, { code: '42501' }, 'not-accepted'],
    [400, { code: '23514' }, 'invalid-input'],
    [409, { code: 'PT409', details: 'PRICE_CHANGED' }, 'offer-changed'],
    [409, { code: 'PT409', details: 'ADDON_UNAVAILABLE' }, 'offer-changed'],
    [409, { code: 'PT409', details: 'ADDON_OPTION_CONFLICT' }, 'offer-changed'],
    [409, { code: 'PT409', details: 'CUSTOMER_DEACTIVATED' }, 'deactivated'],
    [409, { code: 'PT409', details: 'EMAIL_NOT_VERIFIED' }, 'email-not-verified'],
  ])('maps a refused booking with HTTP %s and %j to %s', async (status, body, error) => {
    respond(status, body);
    expect(await service.send(booking)).toEqual({ ok: false, error });
    const [url, init] = fetch.mock.calls[0];
    expect(new URL(String(url)).pathname).toBe('/rest/v1/rpc/submit_booking_request');
    // The total only shows what the customer saw. The database sets the customer, status and prices.
    expect(JSON.parse(String(init?.body))).toEqual({
      target_package_id: 'p1',
      new_event_name: 'Sanding',
      new_event_date: '2090-09-12',
      new_venue_name: 'Dewan',
      attendance: 300,
      new_contact_phone: '60123456789',
      chosen_addons: [{ addon_id: 'a1', quantity: 5 }],
      reviewed_total_sen: 8900,
    });
  });
});
