import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { BookingService } from '../bookings/booking.service';
import { PackageService } from '../packages/package.service';
import { EventDetailComponent } from './event-detail.component';
import { EventListComponent } from './event-list.component';
import { EventService, type AdminEvent } from './event.service';

const event: AdminEvent = {
  id: 'e1',
  customerId: 'c1',
  customerName: 'Sofea Aziz',
  customerEmail: 'sofea@example.test',
  customerIsActive: true,
  bookingRequestId: 'r1',
  replacesEventId: null,
  replacedByEventId: null,
  slug: 'sofea-irfan-0123456789',
  eventName: 'Sanding',
  eventDate: '2090-09-12',
  startTime: '11:00:00',
  venueName: 'Dewan Seri',
  expectedAttendance: 300,
  brideName: 'Sofea',
  groomName: 'Irfan',
  packageName: 'Signature',
  printedInvitations: 20,
  uploadDays: 7,
  retentionDays: 30,
  features: ['camera', 'wishes'],
  uploadsEndOn: '2090-09-19',
  retentionEndsOn: '2090-10-12',
  keptUploadsEndOn: null,
  keptRetentionEndsOn: null,
  stage: 'published',
  storageGb: 30,
  internalNote: 'Heavy uploads expected',
};
const ok = <T>(value: T) => ({ ok: true as const, value });

describe('Admin event pages', () => {
  const getRequest = vi.fn();
  const events = {
    listEvents: vi.fn<EventService['listEvents']>(),
    getEvent: vi.fn<EventService['getEvent']>(),
    listPurchases: vi.fn<EventService['listPurchases']>(),
    listHistory: vi.fn<EventService['listHistory']>(),
    correctDetails: vi.fn<EventService['correctDetails']>(),
    moveDate: vi.fn<EventService['moveDate']>(),
    extend: vi.fn<EventService['extend']>(),
    upgrade: vi.fn<EventService['upgrade']>(),
    correctPayment: vi.fn<EventService['correctPayment']>(),
    cancel: vi.fn<EventService['cancel']>(),
    saveNote: vi.fn<EventService['saveNote']>(),
  };

  beforeEach(() => {
    Object.values(events).forEach((method) => method.mockReset());
    const addons = [{ addonId: 'a1', name: 'Printed QR code', quantity: 20 }];
    getRequest.mockReset().mockResolvedValue(ok({ addons, reference: 'VWD-2026-000123' }));
    events.listEvents.mockResolvedValue(ok({ events: [event], hasNextPage: false }));
    events.getEvent.mockImplementation(async (id) => ok({ ...event, id }));
    events.listPurchases.mockResolvedValue(
      ok([
        {
          id: 'p1',
          kind: 'package',
          packageName: 'Signature',
          amountSen: 7900,
          reference: 'REF-1',
          purchasedOn: '2026-12-22',
          isOnline: true,
          isSimulated: true,
        },
      ]),
    );
    events.listHistory.mockResolvedValue(
      ok([
        {
          id: 1,
          action: 'event_date_changed',
          actorName: 'Dua Dara Admin',
          reason: 'New hall date',
          changes: [{ field: 'event_date', before: '2090-09-01', after: '2090-09-12' }],
          createdAt: '2026-12-22T08:00:00Z',
          customerInformed: false,
        },
      ]),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/events', component: EventListComponent },
          { path: 'admin/events/:eventId', component: EventDetailComponent },
        ]),
        { provide: EventService, useValue: events },
        { provide: BookingService, useValue: { getRequest } },
        {
          provide: PackageService,
          useValue: {
            listPackages: async () =>
              ok([
                {
                  id: 'p2',
                  name: 'Ultimate',
                  recommendedFor: '',
                  priceSen: 14900,
                  uploadDays: 30,
                  retentionDays: 90,
                  storageGb: 60,
                  printedInvitations: 50,
                  status: 'active',
                },
              ]),
          },
        },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    const settle = () => harness.fixture.whenStable();
    await settle();
    const view = () => harness.routeNativeElement as HTMLElement;
    const button = (label: string) =>
      [...view().querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
    return {
      harness,
      settle,
      view,
      button,
      text: () => (view().textContent ?? '').replace(/\s+/g, ' '),
      async click(label: string) {
        button(label)!.click();
        await settle();
      },
      async pick(selector: string) {
        view().querySelector<HTMLInputElement>(selector)!.click();
        await settle();
      },
      async fill(name: string, value: string) {
        const field = view().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
        await settle();
      },
    };
  }

  it('lists current events first and filters by stage', async () => {
    const page = await open('/admin/events');
    expect(events.listEvents).toHaveBeenCalledExactlyOnceWith('current', 0);
    expect(page.text()).toContain('Sofea Aziz');
    expect(page.view().querySelector('a[href="/admin/events/e1"]')).toBeTruthy();
    await page.click('Ended');
    expect(events.listEvents).toHaveBeenLastCalledWith('ended', 0);
  });

  it('shows the customer, purchases, storage and history on one page', async () => {
    const page = await open('/admin/events/e1');
    for (const text of [
      'sofea@example.test',
      'Sofea & Irfan',
      'Guest camera, Guest wishes',
      'Simulated, not revenue',
      'Printed QR code× 20',
      '30 GB allocated',
      'Wedding date moved',
      'Reason: New hall date',
      'Wedding date: 2090-09-01 → 2090-09-12',
    ]) {
      expect(page.text()).toContain(text);
    }
    for (const link of ['/admin/customers/c1', '/admin/bookings/r1', `/e/${event.slug}`]) {
      expect(page.view().querySelector(`a[href="${link}"]`)).toBeTruthy();
    }
  });

  it('shows printed invitations and changed totals in words', async () => {
    const entry = { actorName: 'Dua Dara Admin', reason: null, createdAt: '2026-12-22T08:00:00Z' };
    events.listHistory.mockResolvedValue(
      ok([
        {
          ...entry,
          id: 2,
          action: 'event_upgraded',
          changes: [{ field: 'printed_invitations', before: 20, after: 50 }],
          customerInformed: false,
        },
        {
          ...entry,
          id: 1,
          action: 'request_reapproved',
          changes: [{ field: 'total_sen', before: 10500, after: 20550 }],
          customerInformed: true,
        },
      ]),
    );
    const page = await open('/admin/events/e1');
    for (const text of [
      '20 printed invitations',
      'Printed invitations: 20 → 50',
      'Booking approved again',
      'The customer was told',
      'Total: RM 105 → RM 205.50',
    ]) {
      expect(page.text()).toContain(text);
    }
  });

  it('corrects details without touching the date', async () => {
    events.correctDetails.mockResolvedValue(ok(undefined));
    const page = await open('/admin/events/e1');
    await page.click('Correct details');
    expect(page.view().querySelector('[name="eventDate"]')).toBeNull();
    await page.fill('venueName', '');
    await page.click('Save details');
    expect(page.text()).toContain('Enter the venue.');
    await page.fill('venueName', 'Dewan Baru');
    await page.click('Save details');
    expect(events.correctDetails).toHaveBeenCalledExactlyOnceWith(
      'e1',
      expect.objectContaining({
        eventName: 'Sanding',
        venueName: 'Dewan Baru',
        expectedAttendance: 300,
      }),
    );
    expect(page.text()).toContain('Wedding details corrected.');
    expect(events.getEvent).toHaveBeenCalledTimes(2);
  });

  it('keeps the deadlines of a published event that moves earlier, unless allowed', async () => {
    events.moveDate.mockResolvedValue(ok(undefined));
    const page = await open('/admin/events/e1');
    await page.click('Move date');
    await page.fill('eventDate', '2090-09-01');
    expect(page.text()).toContain('kept until 12 Oct 2090');
    await page.pick('[name="allowShorter"]');
    expect(page.text()).toContain('kept until 1 Oct 2090');
    await page.click('Move date');
    expect(page.text()).toContain('Enter a reason.');
    await page.fill('reason', ' Hall changed ');
    await page.click('Move date');
    expect(events.moveDate).toHaveBeenCalledExactlyOnceWith(
      'e1',
      '2090-09-01',
      'Hall changed',
      true,
    );
  });

  it('extends an event, but never reduces it', async () => {
    events.extend.mockResolvedValue(ok(undefined));
    const page = await open('/admin/events/e1');
    await page.click('Extend');
    await page.fill('reason', 'Album nearly full');
    await page.fill('storageGb', '20');
    await page.click('Extend event');
    expect(page.text()).toContain('An event can only be extended.');
    await page.fill('storageGb', '60');
    await page.click('Extend event');
    expect(events.extend).toHaveBeenCalledExactlyOnceWith(
      'e1',
      { uploadDays: 7, retentionDays: 30, storageGb: 60 },
      'Album nearly full',
    );
  });

  it('records a paid upgrade once it is verified, and explains a refusal', async () => {
    events.upgrade.mockResolvedValue({ ok: false, error: 'payment-recorded' });
    const page = await open('/admin/events/e1');
    await page.click('Upgrade package');
    await page.fill('amount', '0');
    await page.fill('reference', 'REF-2');
    await page.click('Confirm payment and upgrade');
    expect(page.text()).toContain('Choose the new package.');
    expect(page.text()).toContain('Use Extend for a free change.');
    await page.pick('.option input');
    await page.fill('amount', '70');
    await page.pick('[name="verified"]');
    await page.click('Confirm payment and upgrade');
    expect(events.upgrade).toHaveBeenCalledExactlyOnceWith(
      'e1',
      'p2',
      expect.objectContaining({ amountSen: 7000, reference: 'REF-2' }),
    );
    // The form keeps its values, so the reference can be corrected.
    expect(page.text()).toContain('This payment reference is already recorded.');
    expect(page.view().querySelector<HTMLInputElement>('[name="reference"]')?.value).toBe('REF-2');
  });

  it('corrects the reference of a manual payment, but never its amount', async () => {
    events.correctPayment.mockResolvedValue(ok(undefined));
    const simulated = {
      id: 'p1',
      kind: 'package' as const,
      packageName: 'Signature',
      amountSen: 7900,
      reference: 'FPX-1',
      purchasedOn: '2026-12-22',
      isOnline: true,
      isSimulated: true,
    };
    const manual = {
      ...simulated,
      id: 'p2',
      reference: 'REF-1',
      isOnline: false,
      isSimulated: false,
    };
    events.listPurchases.mockResolvedValue(ok([simulated, manual]));
    const page = await open('/admin/events/e1');
    await page.click('Correct');
    expect(page.view().querySelector('[name="amount"]')).toBeNull();
    await page.fill('reference', ' REF-2 ');
    await page.click('Save payment details');
    expect(page.text()).toContain('Enter a reason.');
    await page.fill('reason', 'Typing mistake');
    await page.click('Save payment details');
    expect(events.correctPayment).toHaveBeenCalledExactlyOnceWith(
      'p2',
      { reference: 'REF-2', paidOn: '2026-12-22' },
      'Typing mistake',
    );
    expect(page.text()).toContain('Payment details corrected.');
  });

  it('shows the booking reference, also for an event whose booking has no add-ons', async () => {
    getRequest.mockResolvedValue(ok({ addons: [], reference: 'VWD-2026-000123' }));
    const page = await open('/admin/events/e1');
    expect(page.text()).toContain('Booking reference VWD-2026-000123');
  });

  it('opens an older event without a booking, and shows no booking reference', async () => {
    events.getEvent.mockResolvedValue(ok({ ...event, bookingRequestId: null }));
    const page = await open('/admin/events/e1');
    expect(page.text()).toContain('Sanding');
    expect(page.text()).not.toContain('Booking reference');
    expect(getRequest).not.toHaveBeenCalled();
  });

  it('says when the add-ons could not be loaded', async () => {
    getRequest.mockResolvedValue({ ok: false, error: 'unavailable' });
    const page = await open('/admin/events/e1');
    expect(page.text()).toContain('Add-ons could not be loaded.');
  });

  it('cancels only with a reason', async () => {
    events.cancel.mockResolvedValue(ok(undefined));
    const page = await open('/admin/events/e1');
    await page.click('Cancel event');
    expect(page.text()).toContain('does not refund the payment automatically');
    expect(page.text()).toContain('cannot pay for another booking');
    expect(page.text()).toContain('use Move date');
    await page.click('Cancel event');
    expect(events.cancel).not.toHaveBeenCalled();
    await page.fill('reason', 'Wedding called off');
    await page.click('Cancel event');
    expect(events.cancel).toHaveBeenCalledExactlyOnceWith('e1', 'Wedding called off');
  });

  it.each([
    ['ended', ['Extend']],
    ['cancelled', []],
  ] as const)('offers only what still works for an event that is %s', async (stage, expected) => {
    events.getEvent.mockResolvedValue(ok({ ...event, stage }));
    const page = await open('/admin/events/e1');
    const offered = ['Correct details', 'Move date', 'Upgrade package', 'Extend', 'Cancel event'];
    expect(offered.filter((label) => page.button(label))).toEqual(expected);
    expect(page.view().querySelector(`a[href="/e/${event.slug}"]`)).toBeNull();
  });

  it('loads the other event when a link opens it', async () => {
    const page = await open('/admin/events/e1');
    await page.harness.navigateByUrl('/admin/events/e2');
    await page.settle();
    expect(events.getEvent).toHaveBeenLastCalledWith('e2');
  });

  it('still shows the event when its history cannot be loaded', async () => {
    events.listHistory.mockResolvedValue({ ok: false, error: 'unavailable' });
    const page = await open('/admin/events/e1');
    expect(page.text()).toContain('History could not be loaded.');
    expect(page.text()).toContain('Sofea Aziz');
  });
});
