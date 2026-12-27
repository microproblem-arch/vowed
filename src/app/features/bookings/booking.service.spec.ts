import { TestBed } from '@angular/core/testing';
import { createClient } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { eventStatus } from './booking-feedback';
import { BOOKING_PAGE_SIZE, BookingService } from './booking.service';

const row = {
  id: 'r1',
  reference: 'VWD-2026-000123',
  customer_id: 'c1',
  customer_name: 'Sofea',
  customer_email: 'sofea@example.test',
  customer_is_active: true,
  event_name: 'Sanding',
  event_date: '2027-09-12',
  venue_name: 'Dewan Seri',
  expected_attendance: 300,
  status: 'submitted',
  created_at: '2026-12-22T08:00:00Z',
  event_id: null,
  quoted_price_sen: 4990,
  package_snapshot: {
    id: 'p1',
    name: 'Signature',
    description: '',
    recommended_for: '',
    price_sen: 7900,
    promo_price_sen: null,
    promo_starts_at: null,
    promo_ends_at: null,
    upload_days: 7,
    retention_days: 30,
    features: ['camera'],
    themes: ['ivory'],
    photo_filters: ['original'],
    storage_allocation_gb: 30,
    status: 'active',
  },
  closing_reason: null,
  contact_phone: '60123456789',
  addons: [
    {
      addon_id: 'a1',
      group_id: 'g1',
      name: 'Printed QR code',
      unit_price_sen: 200,
      quantity: 20,
      total_sen: 4000,
    },
  ],
  total_sen: 8990,
  approved_total_sen: 7990,
  customer_update_needed: true,
  version: 'v1',
};

describe('BookingService', () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  let service: BookingService;

  beforeEach(() => {
    fetch.mockReset();
    // The real client with a fake network, so the tests cover the requests PostgREST receives.
    const client = createClient('http://supabase.test', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT, useValue: client }] });
    service = TestBed.inject(BookingService);
  });

  const respond = (status: number, body: unknown) =>
    fetch.mockResolvedValue(new Response(JSON.stringify(body), { status }));
  const sent = () => ({
    path: new URL(String(fetch.mock.calls[0][0])).pathname,
    body: JSON.parse(String(fetch.mock.calls[0][1]?.body)),
  });

  it('reads the agreed price and package, not the current ones', async () => {
    respond(200, [row]);
    const result = await service.getRequest('r1');

    expect(result.ok && result.value.agreedPackage?.priceSen).toBe(4990);
    expect(result.ok && result.value.agreedPackage?.contents.storageGb).toBe(30);
    // This copy is from before packages could include printed invitations.
    expect(result.ok && result.value.agreedPackage?.contents.printedInvitations).toBe(0);
    expect(result.ok && result.value).toMatchObject({
      reference: 'VWD-2026-000123',
      contactPhone: '60123456789',
      addons: [{ addonId: 'a1', groupId: 'g1', unitPriceSen: 200, quantity: 20, totalSen: 4000 }],
      totalSen: 8990,
    });
  });

  it('asks for one extra row to detect a next page', async () => {
    respond(200, Array(BOOKING_PAGE_SIZE + 1).fill(row));
    const result = await service.listRequests({ status: 'submitted', customerId: 'c1' }, 25);

    expect(sent().body).toEqual({
      request_status: 'submitted',
      target_customer_id: 'c1',
      page_limit: BOOKING_PAGE_SIZE + 1,
      page_offset: 25,
      reference_search: null,
    });
    expect(result.ok && result.value.requests).toHaveLength(BOOKING_PAGE_SIZE);
    expect(result.ok && result.value.hasNextPage).toBe(true);
  });

  it('searches by reference', async () => {
    respond(200, [row]);
    await service.listRequests({ reference: '000123' }, 0);
    expect(sent().body).toMatchObject({ request_status: null, reference_search: '000123' });
  });

  it('names only the add-on and quantity, because the database sets the prices', async () => {
    respond(200, null);
    await service.correctAddons('r1', [
      {
        addonId: 'a1',
        groupId: null,
        name: 'Printed QR code',
        unitPriceSen: 200,
        quantity: 5,
        totalSen: 1000,
      },
    ]);
    expect(sent()).toEqual({
      path: '/rest/v1/rpc/correct_booking_addons',
      body: { target_request_id: 'r1', chosen_addons: [{ addon_id: 'a1', quantity: 5 }] },
    });
  });

  /** The booking as an Admin page read it. */
  async function readBooking() {
    respond(200, [row]);
    const result = await service.getRequest('r1');
    fetch.mockClear();
    return result.ok ? result.value : expect.fail('The booking was not read');
  }

  it('approves the version of the booking that the Admin read', async () => {
    const reviewed = await readBooking();
    respond(200, null);
    expect(reviewed).toMatchObject({ approvedTotalSen: 7990, customerUpdateNeeded: true });
    await service.approveRequest(reviewed, true);
    expect(sent()).toEqual({
      path: '/rest/v1/rpc/approve_booking_request',
      body: { target_request_id: 'r1', reviewed_version: 'v1', customer_informed: true },
    });
  });

  it('reads the history of a booking', async () => {
    const row = { id: 1, action: 'request_reapproved', reason: null, changes: null };
    respond(200, [{ ...row, actor_name: 'Aina', created_at: 'now', customer_informed: true }]);
    expect(await service.listHistory('r1')).toEqual({
      ok: true,
      value: [{ ...row, actorName: 'Aina', createdAt: 'now', changes: [], customerInformed: true }],
    });
    expect(sent()).toEqual({
      path: '/rest/v1/rpc/list_booking_history',
      body: { target_request_id: 'r1' },
    });
  });

  it('confirms the payment of the booking that the Admin read', async () => {
    const reviewed = await readBooking();
    respond(200, 'event-1');
    const payment = {
      amountSen: 8990,
      reference: 'REF-1',
      paidOn: '2026-12-22',
    };

    expect(await service.confirmPayment(reviewed, payment, false)).toEqual({
      ok: true,
      value: 'event-1',
    });
    expect(sent()).toEqual({
      path: '/rest/v1/rpc/confirm_booking_payment',
      body: {
        target_request_id: 'r1',
        reviewed_version: 'v1',
        paid_amount_sen: 8990,
        paid_reference: 'REF-1',
        paid_on: '2026-12-22',
        customer_informed: false,
      },
    });
  });

  it.each([
    [409, { code: '23505' }, 'duplicate-request'],
    [409, { code: 'PT409', details: 'PAYMENT_ALREADY_RECORDED' }, 'payment-recorded'],
    [409, { code: 'PT409', details: 'BOOKING_REFERENCE_GIVEN' }, 'booking-reference-given'],
    [409, { code: 'PT409', details: 'REQUEST_CHANGED' }, 'request-changed'],
    [409, { code: 'PT409', details: 'CUSTOMER_DEACTIVATED' }, 'customer-deactivated'],
    [409, { code: 'PT409', details: 'PRICE_CHANGED' }, 'price-changed'],
    [409, { code: 'PT409', details: 'ADDON_UNAVAILABLE' }, 'addon-unavailable'],
    [409, { code: 'PT409', details: 'AMOUNT_MISMATCH' }, 'amount-mismatch'],
    [409, { code: 'PT409', details: 'ADDON_OPTION_CONFLICT' }, 'option-conflict'],
    [409, { code: 'PT409', details: 'CUSTOMER_NOT_INFORMED' }, 'customer-not-informed'],
    [404, { code: 'PT404', details: 'CUSTOMER_NOT_FOUND' }, 'not-found'],
    [404, { code: 'PGRST202', details: 'No function matches' }, 'unavailable'],
    [403, { code: '42501' }, 'forbidden'],
    [500, { code: 'XX000' }, 'unavailable'],
  ] as const)('maps an HTTP %s with %j to %s', async (status, body, error) => {
    respond(status, body);
    expect(await service.closeRequest('r1', 'cancel', 'Reason')).toEqual({ ok: false, error });
  });

  it.each([
    [{ status: 'published', retentionEndsOn: '2026-12-22' }, 'Published'],
    [{ status: 'published', retentionEndsOn: '2026-12-21' }, 'Ended'],
    [{ status: 'cancelled', retentionEndsOn: '2026-12-21' }, 'Cancelled'],
  ] as const)('shows %j as %s', (event, label) => {
    expect(eventStatus(event, '2026-12-22').label).toBe(label);
  });
});
