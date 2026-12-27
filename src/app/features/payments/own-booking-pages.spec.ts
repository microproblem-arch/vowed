import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import type { AddonOption } from '../addons/addon.service';
import { SettingsService } from '../settings/settings.service';
import { OwnBookingsComponent } from './own-bookings.component';
import { OwnBookingService, type OwnBooking } from './own-booking.service';
import { RequestBookingComponent } from './request-booking.component';

const booking: OwnBooking = {
  id: 'r1',
  reference: 'VWD-2026-000123',
  eventName: 'Sanding',
  eventDate: '2090-09-12',
  venueName: 'Dewan Seri',
  status: 'approved',
  packageName: 'Signature',
  priceSen: 7900,
  addons: [
    {
      addonId: 'a1',
      groupId: null,
      name: 'Printed QR code',
      unitPriceSen: 200,
      quantity: 20,
      totalSen: 4000,
    },
  ],
  totalSen: 11900,
  approvedTotalSen: 11900,
  printedInvitations: 20,
  storageGb: 5,
  customerUpdateNeeded: false,
};
const printedQr: AddonOption = {
  id: 'a1',
  name: 'Printed QR code',
  description: '',
  unitPriceSen: 200,
  maxQuantity: 50,
  group: null,
  lineName: 'Printed QR code',
};
const ok = <T>(value: T) => ({ ok: true as const, value });

describe('Customer booking pages', () => {
  const payments = {
    listBookings: vi.fn<OwnBookingService['listBookings']>(),
    listAddons: vi.fn<OwnBookingService['listAddons']>(),
    listPackages: vi.fn<OwnBookingService['listPackages']>(),
    send: vi.fn<OwnBookingService['send']>(),
    withdraw: vi.fn<OwnBookingService['withdraw']>(),
  };

  const getWhatsappNumber = vi.fn<SettingsService['getWhatsappNumber']>();

  beforeEach(() => {
    Object.values(payments).forEach((method) => method.mockReset());
    getWhatsappNumber.mockReset().mockResolvedValue(ok('60100000000'));
    payments.listBookings.mockResolvedValue(ok([booking]));
    payments.listAddons.mockResolvedValue(ok([printedQr]));
    payments.listPackages.mockResolvedValue(
      ok([
        {
          id: 'p1',
          name: 'Signature',
          recommendedFor: '',
          priceSen: 7900,
          uploadDays: 7,
          retentionDays: 30,
          status: 'active',
          description: '',
          features: ['qr', 'download'],
          themes: ['ivory'],
          photoFilters: ['original'],
          storageGb: 5,
          printedInvitations: 20,
        },
      ]),
    );
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'couple/bookings', component: OwnBookingsComponent },
          { path: 'couple/bookings/new', component: RequestBookingComponent },
        ]),
        { provide: OwnBookingService, useValue: payments },
        { provide: SettingsService, useValue: { getWhatsappNumber } },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    const view = () => harness.routeNativeElement as HTMLElement;
    const button = (label: string) =>
      [...view().querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
    return {
      view,
      button,
      text: () => view().textContent ?? '',
      whatsappLinks: () => [
        ...view().querySelectorAll<HTMLAnchorElement>('a[href^="https://wa.me/"]'),
      ],
      async fill(name: string, value: string) {
        const field = view().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
        await harness.fixture.whenStable();
      },
      async click(label: string) {
        button(label)!.click();
        await harness.fixture.whenStable();
      },
    };
  }

  it('shows the total and says how to pay, without a way to pay online', async () => {
    const waiting = { ...booking, id: 'r2', status: 'submitted' as const };
    payments.listBookings.mockResolvedValue(ok([booking, waiting]));
    const page = await open('/couple/bookings');
    const [approved, submitted] = page.view().querySelectorAll('li');
    expect(approved.textContent).toContain('RM 119');
    expect(approved.textContent).toContain('payment instructions on WhatsApp');
    expect(approved.textContent).toContain('Write the booking reference in your payment details');
    expect(submitted.textContent).not.toContain('payment details');
    expect(submitted.textContent).toContain('Waiting for approval');
    expect(submitted.textContent).not.toContain('payment instructions');
    expect(page.text()).not.toContain('FPX');
  });

  it.each(['submitted', 'approved', 'booked', 'declined', 'cancelled', 'withdrawn'] as const)(
    'shows the booking reference when a booking is %s',
    async (status) => {
      payments.listBookings.mockResolvedValue(ok([{ ...booking, status }]));
      const page = await open('/couple/bookings');
      expect(page.view().querySelector('li')?.textContent).toContain('VWD-2026-000123');
    },
  );

  it.each<[Partial<OwnBooking>, string]>([
    [
      { status: 'submitted', approvedTotalSen: 10500, customerUpdateNeeded: true },
      'The total changed from RM 105 to RM 119. Dua Dara will confirm it before you pay.',
    ],
    [
      { status: 'submitted', customerUpdateNeeded: true },
      'Dua Dara changed the package or add-ons of this booking and will confirm it before you pay.',
    ],
    [
      { status: 'approved', customerUpdateNeeded: true },
      'Dua Dara changed the package or add-ons of this booking. The total is still RM 119.',
    ],
  ])('tells the customer about a change: %j', async (changes, notice) => {
    payments.listBookings.mockResolvedValue(ok([{ ...booking, ...changes }]));
    const page = await open('/couple/bookings');
    expect(page.text().replace(/\s+/g, ' ')).toContain(notice);
  });

  it.each<Partial<OwnBooking>>([
    {},
    { status: 'submitted', approvedTotalSen: null },
    { status: 'cancelled', customerUpdateNeeded: true, approvedTotalSen: 10500 },
  ])('shows no change notice when there is nothing to know: %j', async (changes) => {
    payments.listBookings.mockResolvedValue(ok([{ ...booking, ...changes }]));
    const page = await open('/couple/bookings');
    expect(page.text()).not.toMatch(/total changed|changed the package/);
  });

  it('sends the customer of a paid booking to Dua Dara to move or cancel it', async () => {
    payments.listBookings.mockResolvedValue(ok([{ ...booking, status: 'booked' }]));
    const page = await open('/couple/bookings');
    expect(page.button('Withdraw booking')).toBeUndefined();
    expect(page.text()).toContain('cancel the event or ask about a refund');
    expect(page.text()).toContain('does not refund your payment automatically');
    expect(page.whatsappLinks()).toHaveLength(1);
  });

  async function fillBooking() {
    const page = await open('/couple/bookings/new');
    await page.fill('eventName', ' Sanding ');
    await page.fill('eventDate', '2090-09-12');
    await page.fill('venueName', 'Dewan Seri');
    await page.fill('expectedAttendance', '300');
    await page.fill('contactPhone', '012-345 6789');
    page.view().querySelector<HTMLInputElement>('.option input')!.click();
    await page.fill('quantity-a1', '20');
    return page;
  }
  const details = {
    eventName: 'Sanding',
    eventDate: '2090-09-12',
    venueName: 'Dewan Seri',
    expectedAttendance: 300,
    contactPhone: '60123456789',
    packageId: 'p1',
    addons: booking.addons,
    totalSen: 11900,
  };

  it('shows printed invitations and storage with the package and in the total', async () => {
    const page = await fillBooking();
    const included = '20 printed invitations · 5 GB of photo storage';
    expect(page.view().querySelector('.option')?.textContent).toContain(included);
    expect(page.view().querySelector('app-booking-total')?.textContent).toContain(included);
    expect(page.text().split('Printing and delivery are arranged')).toHaveLength(2);
  });

  it('leaves out printing when the package has no printed invitations', async () => {
    const listed = await payments.listPackages();
    const [offer] = listed.ok ? listed.value : expect.fail();
    payments.listPackages.mockResolvedValue(ok([{ ...offer, printedInvitations: 0 }]));
    const page = await fillBooking();
    expect(page.view().querySelector('.option')?.textContent).toContain('5 GB of photo storage');
    expect(page.text()).not.toMatch(/printed invitation|Printing and delivery/);
  });

  it('shows what the package of a booking agreed', async () => {
    const page = await open('/couple/bookings');
    expect(page.text()).toContain('20 printed invitations · 5 GB of photo storage');
  });

  it('sends a booking with its package, add-ons and total', async () => {
    payments.send.mockResolvedValue(ok('r1'));
    const page = await fillBooking();
    expect(page.view().querySelector('app-booking-total .total')?.textContent).toContain('RM 119');
    await page.click('Send booking');
    expect(payments.send).toHaveBeenCalledExactlyOnceWith(details);
    expect(TestBed.inject(Router).url).toBe('/couple/bookings');
  });

  it('offers WhatsApp with the booking details once the booking is saved', async () => {
    payments.send.mockResolvedValue(ok('r1'));
    const page = await fillBooking();
    expect(page.whatsappLinks()).toEqual([]);
    await page.click('Send booking');
    expect(page.view().querySelector('[role="status"]')?.textContent).toContain(
      'Its reference is VWD-2026-000123.',
    );
    const [link] = page.whatsappLinks();
    expect(link.textContent?.trim()).toBe('Continue on WhatsApp');
    expect(new URL(link.href).pathname).toBe('/60100000000');
    expect(new URL(link.href).searchParams.get('text')).toBe(
      'Hello Dua Dara, this is about my Vowed booking.\nBooking: VWD-2026-000123\nEvent: Sanding\n' +
        'Date: 12 September 2090\nVenue: Dewan Seri\nTotal: RM 119',
    );
  });

  it('says that the booking is saved, without WhatsApp, when it cannot be read back', async () => {
    payments.send.mockResolvedValue(ok('r1'));
    payments.listBookings.mockResolvedValue({ ok: false, error: 'unavailable' });
    const page = await fillBooking();
    await page.click('Send booking');
    expect(page.text()).toContain('Your booking is saved.');
    expect(page.text()).not.toContain('Its reference is');
    expect(page.whatsappLinks()).toEqual([]);
    payments.listBookings.mockResolvedValue(ok([booking]));
    await page.click('Try again');
    expect(page.whatsappLinks()[0].textContent?.trim()).toBe('Continue on WhatsApp');
  });

  it.each([
    ['no number is set', ok(null)],
    ['the number cannot be read', { ok: false as const, error: 'unavailable' as const }],
  ])('shows bookings without WhatsApp links when %s', async (_, number) => {
    getWhatsappNumber.mockResolvedValue(number);
    const page = await open('/couple/bookings');
    expect(page.text()).toContain('Sanding');
    expect(page.whatsappLinks()).toEqual([]);
  });

  it('links each booking to WhatsApp, and claims nothing was just saved', async () => {
    payments.listBookings.mockResolvedValue(
      ok([booking, { ...booking, id: 'r2', reference: 'VWD-2026-000124' }]),
    );
    const page = await open('/couple/bookings');
    const messages = page
      .whatsappLinks()
      .map((link) => new URL(link.href).searchParams.get('text')?.split('\n')[1]);
    expect(messages).toEqual(['Booking: VWD-2026-000123', 'Booking: VWD-2026-000124']);
    expect(page.text()).not.toContain('Your booking is saved.');
  });

  it('keeps the form when sending fails', async () => {
    payments.send.mockResolvedValue({ ok: false, error: 'duplicate' });
    const page = await fillBooking();
    await page.click('Send booking');
    expect(page.text()).toContain('You already have an unpaid booking');
    expect(page.whatsappLinks()).toEqual([]);
    expect(TestBed.inject(Router).url).toBe('/couple/bookings/new');
    expect(page.view().querySelector<HTMLInputElement>('[name="venueName"]')?.value).toBe(
      'Dewan Seri',
    );
  });

  it('explains missing details before sending', async () => {
    const page = await open('/couple/bookings/new');
    await page.click('Send booking');
    expect(page.text()).toContain('Enter an event name.');
    expect(page.text()).toContain('Enter a valid phone number.');
    expect(page.text()).toContain('Choose a package.');
    expect(payments.send).not.toHaveBeenCalled();
  });

  it('withdraws an unpaid booking after a second click', async () => {
    payments.withdraw.mockResolvedValue(ok(undefined));
    const page = await open('/couple/bookings');
    await page.click('Withdraw booking');
    expect(payments.withdraw).not.toHaveBeenCalled();
    await page.click('Yes, withdraw');
    expect(payments.withdraw).toHaveBeenCalledExactlyOnceWith('r1');
    expect(payments.listBookings).toHaveBeenCalledTimes(2);
  });

  it('shows the new prices when the offer changed, and keeps what was typed', async () => {
    payments.send.mockResolvedValue({ ok: false, error: 'offer-changed' });
    const page = await fillBooking();
    payments.listAddons.mockResolvedValue(ok([{ ...printedQr, unitPriceSen: 300 }]));
    await page.click('Send booking');
    expect(page.text()).toContain('Check your choices and the new total');
    expect(page.view().querySelector('app-booking-total .total')?.textContent).toContain('RM 139');
    expect(page.view().querySelector<HTMLInputElement>('[name="venueName"]')?.value).toBe(
      'Dewan Seri',
    );
  });
});
