import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { OwnBookingsComponent } from './own-bookings.component';
import { PaymentStatusComponent } from './payment-status.component';
import { OwnBookingService, type OnlinePayment, type OwnBooking } from './own-booking.service';
import { RequestBookingComponent } from './request-booking.component';
import { TestBankComponent } from './test-bank.component';

const booking: OwnBooking = {
  id: 'r1',
  eventName: 'Sanding',
  eventDate: '2090-09-12',
  venueName: 'Dewan Seri',
  status: 'approved',
  packageName: 'Signature',
  priceSen: 7900,
  canPayOnline: true,
  latestPayment: null,
};
const payment: OnlinePayment = {
  id: 'pay1',
  eventName: 'Sanding',
  amountSen: 7900,
  status: 'started',
  isSimulated: true,
  checkoutUrl: '/test-bank/pay1',
};
const ok = <T>(value: T) => ({ ok: true as const, value });

describe('Customer payment pages', () => {
  const payments = {
    listBookings: vi.fn<OwnBookingService['listBookings']>(),
    getPayment: vi.fn<OwnBookingService['getPayment']>(),
    listPackages: vi.fn<OwnBookingService['listPackages']>(),
    send: vi.fn<OwnBookingService['send']>(),
    withdraw: vi.fn<OwnBookingService['withdraw']>(),
    start: vi.fn<OwnBookingService['start']>(),
    simulate: vi.fn<OwnBookingService['simulate']>(),
  };

  beforeEach(() => {
    Object.values(payments).forEach((method) => method.mockReset());
    payments.listBookings.mockResolvedValue(ok([booking]));
    payments.getPayment.mockResolvedValue(ok(payment));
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
          { path: 'couple/payments/:paymentId', component: PaymentStatusComponent },
          { path: 'test-bank/:paymentId', component: TestBankComponent },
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

  it('sends the customer to the bank for an approved booking', async () => {
    payments.start.mockResolvedValue(ok('/test-bank/pay1'));
    const page = await open('/couple/bookings');
    expect(page.text()).toContain('RM 79');
    await page.click('Pay with FPX');
    // Only the booking is named. The backend decides the amount.
    expect(payments.start).toHaveBeenCalledExactlyOnceWith('r1');
    expect(TestBed.inject(Router).url).toBe('/test-bank/pay1');
  });

  it('offers no payment before approval or while the bank decides', async () => {
    const waiting = { ...booking, status: 'submitted' as const, canPayOnline: false };
    const processing = {
      ...booking,
      id: 'r2',
      canPayOnline: false,
      latestPayment: { id: 'pay1', status: 'pending' as const },
    };
    payments.listBookings.mockResolvedValue(ok([waiting, processing]));
    const page = await open('/couple/bookings');
    expect(page.button('Pay with FPX')).toBeUndefined();
    expect(page.text()).toContain('Waiting for approval');
    expect(page.text()).toContain('Payment processing');
    // Only the booking without a payment at the bank can be withdrawn.
    const withdraw = [...page.view().querySelectorAll('button')].filter(
      (item) => item.textContent?.trim() === 'Withdraw booking',
    );
    expect(withdraw).toHaveLength(1);
  });

  async function fillBooking() {
    const page = await open('/couple/bookings/new');
    await page.fill('eventName', ' Sanding ');
    await page.fill('eventDate', '2090-09-12');
    await page.fill('venueName', 'Dewan Seri');
    await page.fill('expectedAttendance', '300');
    return page;
  }
  const details = {
    eventName: 'Sanding',
    eventDate: '2090-09-12',
    venueName: 'Dewan Seri',
    expectedAttendance: 300,
  };

  it('sends a booking with the chosen package', async () => {
    payments.send.mockResolvedValue(ok(undefined));
    const page = await fillBooking();
    page.view().querySelector<HTMLInputElement>('.option input')!.click();
    await page.click('Send booking');
    expect(payments.send).toHaveBeenCalledExactlyOnceWith(details, 'p1');
    expect(TestBed.inject(Router).url).toBe('/couple/bookings');
  });

  it('leaves the package to Dua Dara, and keeps the form when sending fails', async () => {
    payments.send.mockResolvedValue({ ok: false, error: 'duplicate' });
    const page = await fillBooking();
    await page.click('Send booking');
    expect(payments.send).toHaveBeenCalledExactlyOnceWith(details, null);
    expect(page.text()).toContain('You already have an unpaid booking');
    expect(page.view().querySelector<HTMLInputElement>('[name="venueName"]')?.value).toBe(
      'Dewan Seri',
    );
  });

  it('explains missing details before sending', async () => {
    const page = await open('/couple/bookings/new');
    await page.click('Send booking');
    expect(page.text()).toContain('Enter an event name.');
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

  it('shows progress only on the booking being paid', async () => {
    payments.listBookings.mockResolvedValue(ok([booking, { ...booking, id: 'r2' }]));
    payments.start.mockReturnValue(new Promise(() => undefined));
    const page = await open('/couple/bookings');
    await page.click('Pay with FPX');
    expect(page.button('Opening the bank…')?.disabled).toBe(true);
    expect(page.button('Pay with FPX')?.disabled).toBe(true);
  });

  it('explains why a payment could not start', async () => {
    payments.start.mockResolvedValue({ ok: false, error: 'not-offered' });
    const page = await open('/couple/bookings');
    await page.click('Pay with FPX');
    expect(page.text()).toContain('Online payment is not available.');
  });

  it('labels the test bank and has no field for bank details', async () => {
    payments.simulate.mockResolvedValue(ok('failed'));
    const page = await open('/test-bank/pay1');
    expect(page.text()).toContain('TEST BANK · SIMULATION · NO REAL MONEY');
    expect(page.view().querySelector('input, textarea, select')).toBeNull();
    await page.click('Simulate a failed payment');
    expect(payments.simulate).toHaveBeenCalledExactlyOnceWith('pay1', 'failed');
    expect(TestBed.inject(Router).url).toBe('/couple/payments/pay1');
  });

  it('never opens the test bank for a real payment', async () => {
    payments.getPayment.mockResolvedValue(ok({ ...payment, isSimulated: false }));
    const page = await open('/test-bank/pay1');
    expect(page.button('Simulate a successful payment')).toBeUndefined();
  });

  it('shows the status of the backend, whatever the address says', async () => {
    const page = await open('/couple/payments/pay1?status=succeeded');
    expect(page.text()).toContain('Payment not finished');
    payments.getPayment.mockResolvedValue(ok({ ...payment, status: 'succeeded' }));
    await page.click('Check again');
    expect(page.text()).toContain('Payment received');
    expect(page.text()).toContain('No money was moved.');
  });
});
