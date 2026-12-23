import { TestBed } from '@angular/core/testing';
import { createClient } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { eventStatus } from './booking-feedback';
import { BOOKING_PAGE_SIZE, BookingService, type BookingRequest } from './booking.service';

const row = {
  id: 'r1',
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
  has_payment_to_review: false,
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
  });

  it('asks for one extra row to detect a next page', async () => {
    respond(200, Array(BOOKING_PAGE_SIZE + 1).fill(row));
    const result = await service.listRequests({ status: 'submitted', customerId: 'c1' }, 25);

    expect(sent().body).toEqual({
      request_status: 'submitted',
      target_customer_id: 'c1',
      page_limit: BOOKING_PAGE_SIZE + 1,
      page_offset: 25,
    });
    expect(result.ok && result.value.requests).toHaveLength(BOOKING_PAGE_SIZE);
    expect(result.ok && result.value.hasNextPage).toBe(true);
  });

  it('confirms a payment with the details and package that the Admin saw', async () => {
    respond(200, 'event-1');
    const request = {
      id: 'r1',
      customerId: 'c1',
      eventName: 'Sanding',
      eventDate: '2027-09-12',
      venueName: 'Dewan Seri',
      expectedAttendance: 300,
    } as BookingRequest;
    const payment = {
      amountSen: 4990,
      reference: 'REF-1',
      paidOn: '2026-12-22',
      replacedEventId: null,
    };

    expect(await service.confirmPayment(request, 'p1', payment)).toEqual({
      ok: true,
      value: 'event-1',
    });
    expect(sent()).toEqual({
      path: '/rest/v1/rpc/create_booking',
      body: {
        target_request_id: 'r1',
        target_customer_id: 'c1',
        target_package_id: 'p1',
        new_event_name: 'Sanding',
        new_event_date: '2027-09-12',
        new_venue_name: 'Dewan Seri',
        attendance: 300,
        paid_amount_sen: 4990,
        paid_reference: 'REF-1',
        paid_on: '2026-12-22',
        replaced_event_id: null,
      },
    });
  });

  it.each([
    [409, { code: '23505' }, 'duplicate-request'],
    [409, { code: 'PT409', details: 'PAYMENT_ALREADY_RECORDED' }, 'payment-recorded'],
    [409, { code: 'PT409', details: 'REQUEST_CHANGED' }, 'request-changed'],
    [409, { code: 'PT409', details: 'CUSTOMER_DEACTIVATED' }, 'customer-deactivated'],
    [409, { code: 'PT409', details: 'REPLACEMENT_REQUIRED' }, 'replacement-required'],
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
