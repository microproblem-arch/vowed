import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { OwnBookingsComponent } from './own-bookings.component';
import { OwnBookingService, type OwnBooking } from './own-booking.service';
import { RequestBookingComponent } from './request-booking.component';

const booking: OwnBooking = {
  id: 'r1',
  eventName: 'Sanding',
  eventDate: '2090-09-12',
  venueName: 'Dewan Seri',
  status: 'approved',
  packageName: 'Signature',
  priceSen: 7900,
  addons: [
    { addonId: 'a1', name: 'Printed QR code', unitPriceSen: 200, quantity: 20, totalSen: 4000 },
  ],
  totalSen: 11900,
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

  beforeEach(() => {
    Object.values(payments).forEach((method) => method.mockReset());
    payments.listBookings.mockResolvedValue(ok([booking]));
    payments.listAddons.mockResolvedValue(
      ok([
        { id: 'a1', name: 'Printed QR code', description: '', unitPriceSen: 200, maxQuantity: 50 },
      ]),
    );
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
    expect(submitted.textContent).toContain('Waiting for approval');
    expect(submitted.textContent).not.toContain('payment instructions');
    expect(page.text()).not.toContain('FPX');
  });

  it('offers no withdrawal once a booking is paid', async () => {
    payments.listBookings.mockResolvedValue(ok([{ ...booking, status: 'booked' }]));
    const page = await open('/couple/bookings');
    expect(page.button('Withdraw booking')).toBeUndefined();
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

  it('sends a booking with its package, add-ons and total', async () => {
    payments.send.mockResolvedValue(ok(undefined));
    const page = await fillBooking();
    expect(page.view().querySelector('app-booking-total .total')?.textContent).toContain('RM 119');
    await page.click('Send booking');
    expect(payments.send).toHaveBeenCalledExactlyOnceWith(details);
    expect(TestBed.inject(Router).url).toBe('/couple/bookings');
  });

  it('keeps the form when sending fails', async () => {
    payments.send.mockResolvedValue({ ok: false, error: 'duplicate' });
    const page = await fillBooking();
    await page.click('Send booking');
    expect(page.text()).toContain('You already have an unpaid booking');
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
    payments.listAddons.mockResolvedValue(
      ok([
        { id: 'a1', name: 'Printed QR code', description: '', unitPriceSen: 300, maxQuantity: 50 },
      ]),
    );
    await page.click('Send booking');
    expect(page.text()).toContain('Check your choices and the new total');
    expect(page.view().querySelector('app-booking-total .total')?.textContent).toContain('RM 139');
    expect(page.view().querySelector<HTMLInputElement>('[name="venueName"]')?.value).toBe(
      'Dewan Seri',
    );
  });
});
