import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { todayInMalaysia } from '../../core/business-date';
import { CustomerService } from '../customers/customer.service';
import { PackageService, type Package } from '../packages/package.service';
import { BookingListComponent } from './booking-list.component';
import { BookingRequestComponent } from './booking-request.component';
import { BookingService, type BookingRequest, type CustomerEvent } from './booking.service';
import { CustomerBookingsComponent } from './customer-bookings.component';
import { NewBookingComponent } from './new-booking.component';

const contents: Package = {
  id: 'p1',
  name: 'Signature',
  description: '',
  recommendedFor: '',
  priceSen: 9900,
  uploadDays: 7,
  retentionDays: 30,
  features: ['camera'],
  themes: ['ivory'],
  photoFilters: ['original'],
  storageGb: 30,
  status: 'active',
};
const request: BookingRequest = {
  id: 'r1',
  customerId: 'c1',
  customerName: 'Sofea Aziz',
  customerEmail: 'sofea@example.test',
  customerIsActive: true,
  eventName: 'Sanding',
  eventDate: '2090-09-12',
  venueName: 'Dewan Seri',
  expectedAttendance: 300,
  status: 'approved',
  createdAt: '2026-12-22T08:00:00Z',
  eventId: null,
  agreedPackage: { priceSen: 7900, contents },
  closingReason: null,
  hasPaymentToReview: false,
};
const cancelledEvent: CustomerEvent = {
  id: 'e1',
  eventName: 'Nikah',
  eventDate: '2090-01-01',
  packageName: 'Essential',
  status: 'cancelled',
  retentionEndsOn: '2090-02-01',
  paidSen: 4900,
  isSimulated: false,
  replacesEventId: null,
};
const ok = <T>(value: T) => ({ ok: true as const, value });

describe('Admin booking pages', () => {
  const bookings = {
    listRequests: vi.fn<BookingService['listRequests']>(),
    getRequest: vi.fn<BookingService['getRequest']>(),
    createRequest: vi.fn<BookingService['createRequest']>(),
    correctDetails: vi.fn<BookingService['correctDetails']>(),
    changePackage: vi.fn<BookingService['changePackage']>(),
    closeRequest: vi.fn<BookingService['closeRequest']>(),
    approveRequest: vi.fn<BookingService['approveRequest']>(),
    resolvePayment: vi.fn<BookingService['resolvePayment']>(),
    listPayments: vi.fn<BookingService['listPayments']>(),
    confirmPayment: vi.fn<BookingService['confirmPayment']>(),
    listCustomerEvents: vi.fn<BookingService['listCustomerEvents']>(),
  };
  let customerIsActive: boolean;
  const listPackages = vi.fn<PackageService['listPackages']>();

  beforeEach(() => {
    customerIsActive = true;
    Object.values(bookings).forEach((method) => method.mockReset());
    bookings.listRequests.mockResolvedValue(ok({ requests: [request], hasNextPage: false }));
    bookings.getRequest.mockResolvedValue(ok(request));
    bookings.listCustomerEvents.mockResolvedValue(ok([]));
    bookings.listPayments.mockResolvedValue(ok([]));
    const retired = { ...contents, id: 'p2', name: 'Retired', status: 'inactive' as const };
    listPackages.mockReset().mockResolvedValue(ok([contents, retired]));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/bookings', component: BookingListComponent },
          { path: 'admin/bookings/:requestId', component: BookingRequestComponent },
          { path: 'admin/customers/:customerId/bookings', component: CustomerBookingsComponent },
          { path: 'admin/customers/:customerId/bookings/new', component: NewBookingComponent },
        ]),
        { provide: BookingService, useValue: bookings },
        {
          provide: PackageService,
          useValue: { listPackages },
        },
        {
          provide: CustomerService,
          useValue: {
            getCustomer: async () =>
              ok({ userId: 'c1', fullName: 'Sofea Aziz', email: '', isActive: customerIsActive }),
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
    return {
      view,
      text: () => view().textContent ?? '',
      button: (label: string) =>
        [...view().querySelectorAll('button')].find((item) => item.textContent?.trim() === label),
      async click(label: string) {
        this.button(label)!.click();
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
      async submit() {
        view()
          .querySelector('form')!
          .dispatchEvent(new Event('submit', { cancelable: true }));
        await settle();
      },
    };
  }

  it('lists unpaid bookings first, with the agreed price', async () => {
    const page = await open('/admin/bookings');

    expect(bookings.listRequests).toHaveBeenCalledWith({ status: 'open' }, 0);
    expect(page.view().querySelector('tbody')?.textContent).toContain('Sofea Aziz');
    expect(page.view().querySelector('tbody')?.textContent).toContain('RM 79');
    await page.click('All');
    expect(bookings.listRequests).toHaveBeenLastCalledWith({ status: undefined }, 0);
  });

  it('records a booking for a customer and opens it', async () => {
    bookings.createRequest.mockResolvedValue(ok('r1'));
    const page = await open('/admin/customers/c1/bookings/new');
    expect(page.text()).not.toContain('Retired');
    await page.submit();
    expect(page.text()).toContain('Choose a package.');
    expect(bookings.createRequest).not.toHaveBeenCalled();

    await page.fill('eventName', ' Sanding ');
    await page.fill('eventDate', '2090-09-12');
    await page.fill('venueName', 'Dewan Seri');
    await page.fill('expectedAttendance', '300');
    await page.pick('input[type="radio"]');
    await page.submit();

    expect(bookings.createRequest).toHaveBeenCalledExactlyOnceWith('c1', 'p1', {
      eventName: 'Sanding',
      eventDate: '2090-09-12',
      venueName: 'Dewan Seri',
      expectedAttendance: 300,
    });
    expect(TestBed.inject(Router).url).toBe('/admin/bookings/r1');
  });

  it('offers no booking for a deactivated customer', async () => {
    customerIsActive = false;
    const page = await open('/admin/customers/c1/bookings/new');
    expect(page.text()).toContain('This customer is deactivated');
    expect(page.view().querySelector('form')).toBeNull();
  });

  it('corrects the wedding details before payment', async () => {
    bookings.correctDetails.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    await page.click('Correct details');
    expect(page.view().querySelector('app-booking-payment')).toBeNull();
    await page.fill('venueName', 'Dewan Baru');
    await page.submit();

    expect(bookings.correctDetails).toHaveBeenCalledExactlyOnceWith('r1', {
      eventName: 'Sanding',
      eventDate: '2090-09-12',
      venueName: 'Dewan Baru',
      expectedAttendance: 300,
    });
    expect(page.text()).toContain('Wedding details corrected.');
  });

  it('approves a booking before its payment can be confirmed', async () => {
    bookings.getRequest.mockResolvedValue(ok({ ...request, status: 'submitted' }));
    bookings.approveRequest.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    expect(page.view().querySelector('app-booking-payment')).toBeNull();
    bookings.getRequest.mockResolvedValue(ok(request));
    await page.click('Approve booking');
    expect(bookings.approveRequest).toHaveBeenCalledExactlyOnceWith('r1', request.agreedPackage);
    expect(page.view().querySelector('app-booking-payment')).not.toBeNull();
  });

  it('cannot approve a booking without a package', async () => {
    const undecided = { ...request, status: 'submitted' as const, agreedPackage: null };
    bookings.getRequest.mockResolvedValue(ok(undecided));
    const page = await open('/admin/bookings/r1');
    expect(page.button('Approve booking')!.disabled).toBe(true);
  });

  it('marks simulated payments and explains one that needs review', async () => {
    const payment = {
      id: 'pay1',
      amountSen: 7900,
      status: 'review' as const,
      isSimulated: true,
      reviewReason: 'AMOUNT_MISMATCH',
      updatedAt: '2026-12-22T08:00:00Z',
    };
    bookings.listPayments.mockResolvedValue(ok([payment]));
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('Simulated');
    expect(page.text()).toContain('another amount than the agreed price');

    bookings.resolvePayment.mockResolvedValue(ok(undefined));
    await page.click('Resolve payment');
    await page.fill('reason', 'Checked with the bank');
    await page.view().querySelector('textarea')!.form!.requestSubmit();
    await vi.waitFor(() => expect(page.text()).toContain('Payment resolved.'));
    expect(bookings.resolvePayment).toHaveBeenCalledWith('pay1', 'Checked with the bank');
  });

  it('needs a reason to decline or cancel', async () => {
    bookings.closeRequest.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    await page.click('Decline booking');
    await page.submit();
    expect(page.text()).toContain('Enter a reason.');
    expect(bookings.closeRequest).not.toHaveBeenCalled();

    await page.fill('reason', 'Date not available');
    await page.submit();
    expect(bookings.closeRequest).toHaveBeenCalledWith('r1', 'decline', 'Date not available');
  });

  it('confirms the agreed price once the Admin has verified the payment', async () => {
    bookings.confirmPayment.mockResolvedValue(ok('e2'));
    const page = await open('/admin/bookings/r1');
    await page.fill('reference', ' REF-1 ');
    await page.submit();
    expect(page.text()).toContain('Confirm that you checked the payment.');
    expect(bookings.confirmPayment).not.toHaveBeenCalled();

    await page.pick('[name="verified"]');
    await page.submit();
    expect(bookings.confirmPayment).toHaveBeenCalledExactlyOnceWith(request, 'p1', {
      amountSen: 7900,
      reference: 'REF-1',
      paidOn: todayInMalaysia(),
      replacedEventId: null,
    });
    expect(page.text()).toContain('Payment confirmed.');
  });

  it('warns about a different amount and explains a repeated payment', async () => {
    bookings.confirmPayment.mockResolvedValue({ ok: false, error: 'payment-recorded' });
    const page = await open('/admin/bookings/r1');
    await page.fill('amount', '50');
    expect(page.text()).toContain('This differs from the agreed RM 79.');
    await page.fill('reference', 'REF-1');
    await page.pick('[name="verified"]');
    await page.submit();
    expect(page.text()).toContain('already recorded for another booking');
  });

  it('lets a booking replace a cancelled event, unless it was replaced already', async () => {
    const replaced = { ...cancelledEvent, id: 'e0', eventName: 'Old' };
    const newer = { ...cancelledEvent, replacesEventId: 'e0' };
    bookings.listCustomerEvents.mockResolvedValue(ok([newer, replaced]));
    const page = await open('/admin/bookings/r1');
    const options = page.view().querySelector('[name="replacedEventId"]')?.textContent;
    expect(options).toContain('Nikah');
    expect(options).not.toContain('Old');
  });

  it('allows no other action while a payment is being confirmed', async () => {
    let finish!: (result: { ok: true; value: string }) => void;
    bookings.confirmPayment.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const page = await open('/admin/bookings/r1');
    await page.fill('reference', 'REF-1');
    await page.pick('[name="verified"]');
    await page.submit();
    for (const label of [
      'Correct details',
      'Change package',
      'Decline booking',
      'Cancel booking',
    ]) {
      expect(page.button(label)!.disabled).toBe(true);
    }
    finish(ok('e2'));
    await vi.waitFor(() => expect(page.text()).toContain('Payment confirmed.'));
  });

  it('keeps an open form when a package list that is no longer needed fails', async () => {
    let finish!: (result: { ok: false; error: 'unavailable' }) => void;
    listPackages.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const page = await open('/admin/bookings/r1');
    await page.click('Change package');
    expect(page.text()).toContain('Loading packages');
    expect(page.text()).not.toContain('No package can be sold');
    await page.click('Back');
    await page.click('Correct details');
    await page.fill('venueName', 'Dewan Baru');
    finish({ ok: false, error: 'unavailable' });
    await new Promise((resolve) => setTimeout(resolve));
    expect(page.view().querySelector<HTMLInputElement>('[name="venueName"]')?.value).toBe(
      'Dewan Baru',
    );
    expect(page.text()).not.toContain('Change not saved');
  });

  it('shows the price of a running promotion', async () => {
    listPackages.mockResolvedValue(ok([{ ...contents, promoPriceSen: 1900 }]));
    const page = await open('/admin/customers/c1/bookings/new');
    expect(page.view().querySelector('.option b')?.textContent).toBe('RM 19');
    expect(page.text()).toContain('Normally RM 99.');
  });

  it('warns when guest uploads for the wedding date have already ended', async () => {
    bookings.getRequest.mockResolvedValue(ok({ ...request, eventDate: '2020-01-01' }));
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('Correct the wedding date first.');
  });

  it('says when cancelled events could not be loaded', async () => {
    bookings.listCustomerEvents.mockResolvedValue({ ok: false, error: 'unavailable' });
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('Cancelled events could not be loaded');
    bookings.listCustomerEvents.mockResolvedValue(ok([cancelledEvent]));
    await page.click('Load again');
    expect(page.view().querySelector('[name="replacedEventId"]')).not.toBeNull();
  });

  it('offers no actions once a booking is closed, and shows why', async () => {
    const closed = { ...request, status: 'declined' as const, closingReason: 'Fully booked' };
    bookings.getRequest.mockResolvedValue(ok(closed));
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('Fully booked');
    expect(page.button('Correct details')).toBeUndefined();
    expect(page.view().querySelector('form')).toBeNull();
  });

  it('shows unpaid bookings and paid events of one customer', async () => {
    bookings.listCustomerEvents.mockResolvedValue(ok([cancelledEvent]));
    const page = await open('/admin/customers/c1/bookings');
    expect(bookings.listRequests).toHaveBeenCalledWith({ status: 'open', customerId: 'c1' }, 0);
    const [unpaid, paid] = page.view().querySelectorAll('tbody');
    expect(unpaid.textContent).toContain('Awaiting payment');
    expect(paid.textContent).toContain('RM 49');
    expect(paid.textContent).toContain('Cancelled');
  });
});
