import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { todayInMalaysia } from '../../core/business-date';
import { AddonService, type Addon } from '../addons/addon.service';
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
  printedInvitations: 20,
  status: 'active',
};
const request: BookingRequest = {
  id: 'r1',
  reference: 'VWD-2026-000123',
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
  contactPhone: '60123456789',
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
  customerUpdateNeeded: false,
  version: 'v1',
};
/** Approved at RM 105, then corrected. */
const changed: BookingRequest = {
  ...request,
  status: 'submitted',
  approvedTotalSen: 10500,
  customerUpdateNeeded: true,
};
const printedQr: Addon = {
  id: 'a1',
  name: 'Printed QR code',
  description: '',
  unitPriceSen: 200,
  maxQuantity: 50,
  status: 'active',
  group: null,
  lineName: 'Printed QR code',
  displayOrder: 0,
};
const booth: Addon = {
  id: 'a2',
  name: 'Ice cream booth',
  description: '',
  unitPriceSen: 45000,
  maxQuantity: 1,
  status: 'active',
  group: null,
  lineName: 'Ice cream booth',
  displayOrder: 0,
};
const dessert = { id: 'g1', name: 'Dessert table', description: '' };
const dessertOption = (id: string, name: string, changes: Partial<Addon> = {}): Addon => ({
  ...booth,
  id,
  name,
  group: dessert,
  lineName: `Dessert table: ${name}`,
  ...changes,
});
const cancelledEvent: CustomerEvent = {
  id: 'e1',
  eventName: 'Nikah',
  eventDate: '2090-01-01',
  packageName: 'Essential',
  status: 'cancelled',
  retentionEndsOn: '2090-02-01',
  paidSen: 4900,
  isSimulated: false,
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
    correctAddons: vi.fn<BookingService['correctAddons']>(),
    confirmPayment: vi.fn<BookingService['confirmPayment']>(),
    listCustomerEvents: vi.fn<BookingService['listCustomerEvents']>(),
    listHistory: vi.fn<BookingService['listHistory']>(),
  };
  let customerIsActive: boolean;
  const listPackages = vi.fn<PackageService['listPackages']>();
  const listAddons = vi.fn<AddonService['listAddons']>();

  beforeEach(() => {
    customerIsActive = true;
    Object.values(bookings).forEach((method) => method.mockReset());
    bookings.listRequests.mockResolvedValue(ok({ requests: [request], hasNextPage: false }));
    bookings.getRequest.mockResolvedValue(ok(request));
    bookings.listCustomerEvents.mockResolvedValue(ok([]));
    bookings.listHistory.mockResolvedValue(ok([]));
    listAddons.mockReset().mockResolvedValue(ok([booth, printedQr]));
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
        { provide: AddonService, useValue: { listAddons } },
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

  it('lists unpaid bookings first, with the total', async () => {
    const page = await open('/admin/bookings');

    expect(bookings.listRequests).toHaveBeenCalledWith({ status: 'open' }, 0);
    expect(page.view().querySelector('tbody')?.textContent).toContain('Sofea Aziz');
    expect(page.view().querySelector('tbody')?.textContent).toContain('RM 119');
    await page.click('All');
    expect(bookings.listRequests).toHaveBeenLastCalledWith({ status: undefined }, 0);
  });

  it('finds a booking by reference in every status, also on the next page', async () => {
    bookings.listRequests.mockResolvedValue(ok({ requests: [request], hasNextPage: true }));
    const page = await open('/admin/bookings');
    expect(page.view().querySelector('tbody')?.textContent).toContain('VWD-2026-000123');
    await page.fill('reference', ' 000123 ');
    expect(bookings.listRequests).toHaveBeenCalledTimes(1);
    await page.submit();
    const search = { status: undefined, reference: '000123' };
    expect(bookings.listRequests).toHaveBeenLastCalledWith(search, 0);
    await page.click('Next');
    expect(bookings.listRequests).toHaveBeenLastCalledWith(search, 25);
    await page.click('Clear');
    expect(bookings.listRequests).toHaveBeenLastCalledWith({ status: 'open' }, 0);
    expect(page.view().querySelector<HTMLInputElement>('[name="reference"]')?.value).toBe('');
  });

  it('ends a search when a status is chosen or the field is emptied', async () => {
    const page = await open('/admin/bookings');
    await page.fill('reference', '000123');
    await page.submit();
    await page.click('Booked');
    expect(bookings.listRequests).toHaveBeenLastCalledWith({ status: 'booked' }, 0);
    await page.fill('reference', '000123');
    await page.submit();
    await page.fill('reference', ' ');
    await page.submit();
    expect(bookings.listRequests).toHaveBeenLastCalledWith({ status: 'open' }, 0);
  });

  it('says when no booking has the reference', async () => {
    const page = await open('/admin/bookings');
    bookings.listRequests.mockResolvedValue(ok({ requests: [], hasNextPage: false }));
    await page.fill('reference', '999999');
    await page.submit();
    expect(page.text()).toContain('No booking has this reference.');
  });

  it('ignores an earlier search that answers late', async () => {
    const page = await open('/admin/bookings');
    let finish!: (result: Awaited<ReturnType<BookingService['listRequests']>>) => void;
    bookings.listRequests.mockReturnValueOnce(new Promise((resolve) => (finish = resolve)));
    await page.fill('reference', '000001');
    await page.submit();
    await page.fill('reference', '000123');
    await page.submit();
    finish(ok({ requests: [], hasNextPage: false }));
    await new Promise((resolve) => setTimeout(resolve));
    expect(page.view().querySelector('tbody')?.textContent).toContain('VWD-2026-000123');
  });

  it.each(['/admin/bookings/r1', '/admin/customers/c1/bookings'])(
    'shows the reference on %s',
    async (url) => {
      expect((await open(url)).text()).toContain('VWD-2026-000123');
    },
  );

  it('explains a booking reference that was typed as the payment reference', async () => {
    bookings.confirmPayment.mockResolvedValue({ ok: false, error: 'booking-reference-given' });
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('Use the bank’s reference, not the booking reference.');
    await page.fill('amount', '119');
    await page.fill('reference', 'VWD-2026-000123');
    await page.pick('[name="verified"]');
    await page.submit();
    expect(page.text()).toContain('This is a Vowed booking reference.');
    const value = (name: string) =>
      page.view().querySelector<HTMLInputElement>(`[name="${name}"]`)?.value;
    expect([value('amount'), value('reference')]).toEqual(['119', 'VWD-2026-000123']);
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
    await page.fill('contactPhone', '012-345 6789');
    await page.pick('input[type="radio"]');
    await page.pick('app-addon-choice input[type="checkbox"]');
    await page.fill('quantity-a1', '51');
    expect(page.text()).toContain('Enter a whole number from 0 to 50.');
    await page.submit();
    expect(bookings.createRequest).not.toHaveBeenCalled();
    await page.fill('quantity-a1', '20');
    expect(page.view().querySelector('app-booking-total .total')?.textContent).toContain('RM 589');
    await page.submit();

    expect(bookings.createRequest).toHaveBeenCalledExactlyOnceWith('c1', {
      eventName: 'Sanding',
      eventDate: '2090-09-12',
      venueName: 'Dewan Seri',
      expectedAttendance: 300,
      contactPhone: '60123456789',
      packageId: 'p1',
      addons: [
        {
          addonId: 'a2',
          groupId: null,
          name: 'Ice cream booth',
          unitPriceSen: 45000,
          quantity: 1,
          totalSen: 45000,
        },
        ...request.addons,
      ],
      totalSen: 58900,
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
      contactPhone: '60123456789',
    });
    expect(page.text()).toContain('Wedding details corrected.');
  });

  it('corrects add-ons at the agreed price, also one that is no longer sold', async () => {
    const dearer = { ...printedQr, unitPriceSen: 900, status: 'inactive' as const };
    const retired = { ...booth, id: 'a3', name: 'Retired booth', status: 'inactive' as const };
    listAddons.mockResolvedValue(ok([booth, dearer, retired]));
    bookings.correctAddons.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    await page.click('Correct add-ons');
    expect(page.view().querySelector('app-booking-payment')).toBeNull();
    expect(page.text()).not.toContain('Retired booth');
    await page.fill('quantity-a1', '0');
    await page.pick('app-addon-choice input[type="checkbox"]');
    await page.fill('quantity-a1', '30');
    await page.click('Save add-ons');

    const lines = bookings.correctAddons.mock.calls[0][1];
    expect(lines.map((line) => [line.addonId, line.unitPriceSen, line.quantity])).toEqual([
      ['a2', 45000, 1],
      ['a1', 200, 30],
    ]);
  });

  it('keeps an agreed option that is no longer sold while other add-ons change', async () => {
    const agreed = {
      addonId: 'o1',
      groupId: 'g1',
      name: 'Dessert table: 50 servings',
      unitPriceSen: 30000,
      quantity: 1,
      totalSen: 30000,
    };
    bookings.getRequest.mockResolvedValue(ok({ ...request, addons: [agreed] }));
    const sold = { status: 'inactive' as const, unitPriceSen: 99900 };
    listAddons.mockResolvedValue(
      ok([
        dessertOption('o1', '50 servings', sold),
        dessertOption('o2', '200 servings'),
        printedQr,
      ]),
    );
    bookings.correctAddons.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    await page.click('Correct add-ons');
    const radios = page
      .view()
      .querySelectorAll<HTMLInputElement>('app-addon-choice [type="radio"]');
    expect([...radios].map((radio) => radio.checked)).toEqual([false, true, false]);
    await page.fill('quantity-a1', '3');
    await page.click('Save add-ons');
    expect(bookings.correctAddons.mock.calls[0][1]).toEqual([
      agreed,
      expect.objectContaining({ addonId: 'a1', quantity: 3 }),
    ]);
  });

  it('shows an add-on that became an option later as it was agreed', async () => {
    // It was booked on its own, with a quantity. Now it belongs to a service.
    listAddons.mockResolvedValue(
      ok([dessertOption('a1', 'Renamed'), dessertOption('o2', '200 servings')]),
    );
    bookings.correctAddons.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    await page.click('Correct add-ons');
    const quantity = page.view().querySelector<HTMLInputElement>('[name="quantity-a1"]')!;
    expect(quantity.closest('label')!.querySelector('b')!.textContent).toBe('Printed QR code');
    await page.fill('quantity-a1', '10');
    await page.click('Save add-ons');
    expect(bookings.correctAddons.mock.calls[0][1]).toEqual([
      { ...request.addons[0], quantity: 10, totalSen: 2000 },
    ]);
  });

  it('explains that a booking has one option of each service', async () => {
    bookings.correctAddons.mockResolvedValue({ ok: false, error: 'option-conflict' });
    const page = await open('/admin/bookings/r1');
    await page.click('Correct add-ons');
    await page.fill('quantity-a1', '3');
    await page.click('Save add-ons');
    expect(page.text()).toContain('Choose one option of each service.');
  });

  it('links the customer’s number to WhatsApp, when there is one', async () => {
    const link = (page: { view: () => HTMLElement }) =>
      page.view().querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]');
    const url = new URL(link(await open('/admin/bookings/r1'))!.href);
    expect(url.pathname).toBe('/60123456789');
    expect(url.searchParams.get('text')).toContain('Booking: VWD-2026-000123');
    expect(url.searchParams.get('text')).toContain('Event: Sanding');
    expect(url.searchParams.get('text')).toContain('Total: RM 119');
  });

  it('shows no WhatsApp link for an older booking without a number', async () => {
    bookings.getRequest.mockResolvedValue(ok({ ...request, contactPhone: null }));
    const page = await open('/admin/bookings/r1');
    expect(page.view().querySelector('a[href^="https://wa.me/"]')).toBeNull();
    expect(page.text()).toContain('Not given');
  });

  it('approves a booking before its payment can be confirmed', async () => {
    bookings.getRequest.mockResolvedValue(ok({ ...request, status: 'submitted' }));
    bookings.approveRequest.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    expect(page.view().querySelector('app-booking-payment')).toBeNull();
    bookings.getRequest.mockResolvedValue(ok(request));
    await page.click('Approve booking');
    expect(bookings.approveRequest).toHaveBeenCalledExactlyOnceWith(
      { ...request, status: 'submitted' },
      false,
    );
    expect(page.view().querySelector('app-booking-payment')).not.toBeNull();
  });

  it('approves a changed booking only after the customer was told', async () => {
    bookings.getRequest.mockResolvedValue(ok(changed));
    bookings.approveRequest.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('Approved: RM 105. New total: RM 119.');
    await page.click('Approve booking');
    expect(page.text()).toContain('Tell the customer about the changes, then tick the box');
    expect(bookings.approveRequest).not.toHaveBeenCalled();
    await page.pick('[name="informed"]');
    expect(page.text()).not.toContain('then tick the box');
    await page.click('Approve booking');
    expect(bookings.approveRequest).toHaveBeenCalledExactlyOnceWith(changed, true);
  });

  it('asks again after every correction', async () => {
    bookings.getRequest.mockResolvedValue(ok(changed));
    bookings.correctAddons.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    await page.pick('[name="informed"]');
    await page.click('Correct add-ons');
    await page.fill('quantity-a1', '3');
    await page.click('Save add-ons');
    expect(page.view().querySelector<HTMLInputElement>('[name="informed"]')!.checked).toBe(false);
    await page.click('Approve booking');
    expect(bookings.approveRequest).not.toHaveBeenCalled();
  });

  it('confirms a payment after changed services only when the customer was told', async () => {
    // Another option at the same price, so the approval still counts.
    const replaced = { ...request, customerUpdateNeeded: true };
    bookings.getRequest.mockResolvedValue(ok(replaced));
    bookings.confirmPayment.mockResolvedValue(ok('e2'));
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('The total is still RM 119.');
    await page.fill('amount', '119');
    await page.fill('reference', 'REF-1');
    await page.pick('[name="verified"]');
    await page.submit();
    expect(page.text()).toContain('Tell the customer about the changes, then tick the box');
    expect(bookings.confirmPayment).not.toHaveBeenCalled();
    await page.pick('[name="informed"]');
    await page.submit();
    expect(bookings.confirmPayment).toHaveBeenCalledExactlyOnceWith(
      replaced,
      expect.objectContaining({ amountSen: 11900 }),
      true,
    );
  });

  it('asks for no confirmation when nothing changed', async () => {
    const page = await open('/admin/bookings/r1');
    expect(page.view().querySelector('[name="informed"]')).toBeNull();
  });

  it.each([
    ['ended', changed, true],
    ['kept', { ...request, customerUpdateNeeded: true }, false],
  ])('says after a correction that the approval was %s', async (_, after, needsApproval) => {
    bookings.correctAddons.mockResolvedValue(ok(undefined));
    const page = await open('/admin/bookings/r1');
    await page.click('Correct add-ons');
    await page.fill('quantity-a1', '3');
    bookings.getRequest.mockResolvedValue(ok(after));
    await page.click('Save add-ons');
    const notice = page.view().querySelector('[role="status"]')!.textContent!;
    expect(notice).toContain('Add-ons corrected.');
    expect(notice.includes('The total changed, so this booking needs approval again.')).toBe(
      needsApproval,
    );
  });

  it('lists the changed booking in the WhatsApp message', async () => {
    const message = async (booking: BookingRequest) => {
      bookings.getRequest.mockResolvedValue(ok(booking));
      const page = await open('/admin/bookings/r1');
      const links = page.view().querySelectorAll<HTMLAnchorElement>('a[href^="https://wa.me/"]');
      const texts = [...links].map((link) => new URL(link.href).searchParams.get('text')!);
      expect(new Set(texts).size).toBe(1);
      return texts[0];
    };
    const text = await message(changed);
    for (const line of [
      'Booking: VWD-2026-000123',
      '- Signature package: RM 79',
      '- 20 × Printed QR code: RM 40',
      'Earlier total: RM 105',
      'New total: RM 119',
      'Please wait for our approval before paying.',
    ]) {
      expect(text.split('\n')).toContain(line);
    }
  });

  it.each(['declined', 'cancelled', 'withdrawn'] as const)(
    'sends no changed total to the customer of a %s booking',
    async (status) => {
      bookings.getRequest.mockResolvedValue(ok({ ...changed, status }));
      const page = await open('/admin/bookings/r1');
      const link = page.view().querySelector<HTMLAnchorElement>('a[href^="https://wa.me/"]')!;
      const text = new URL(link.href).searchParams.get('text');
      expect(text).toContain('Booking: VWD-2026-000123');
      expect(text).not.toMatch(/We changed your booking|New total/);
    },
  );

  it('allows no quantity for an agreed option that has left its service', async () => {
    const agreed = { ...request.addons[0], groupId: 'g1', quantity: 1, totalSen: 200 };
    bookings.getRequest.mockResolvedValue(ok({ ...request, addons: [agreed] }));
    const page = await open('/admin/bookings/r1');
    await page.click('Correct add-ons');
    expect(page.view().querySelector('[name="quantity-a1"]')).toBeNull();
    const boxes = page
      .view()
      .querySelectorAll<HTMLInputElement>('app-addon-choice [type="checkbox"]');
    expect([...boxes].filter((box) => box.checked)).toHaveLength(1);
  });

  it('shows who told the customer, when, and about what', async () => {
    const entry = { actorName: 'Aina', reason: null, customerInformed: false };
    bookings.listHistory.mockResolvedValue(
      ok([
        {
          ...entry,
          id: 2,
          action: 'request_reapproved',
          createdAt: '2026-12-22T08:00:00Z',
          changes: [{ field: 'total_sen', before: 10500, after: 11900 }],
          customerInformed: true,
        },
        {
          ...entry,
          id: 1,
          action: 'request_addons_corrected',
          createdAt: '2026-12-22T07:00:00Z',
          changes: [{ field: 'addons', before: 'Booth × 1', after: 'Sign × 1' }],
        },
      ]),
    );
    const page = await open('/admin/bookings/r1');
    const told = page.view().querySelector('app-event-history li')!.textContent!;
    expect(told).toContain('Aina');
    expect(told).toContain('22 Dec 2026');
    expect(told).toContain('The customer was told');
    expect(told).toContain('Add-ons: Booth × 1 → Sign × 1');
    expect(told).toContain('Total: RM 105 → RM 119');
    expect(bookings.listHistory).toHaveBeenCalledWith('r1');
  });

  it('still shows the booking when its history cannot be loaded', async () => {
    bookings.listHistory.mockResolvedValue({ ok: false, error: 'unavailable' });
    const page = await open('/admin/bookings/r1');
    expect(page.text()).toContain('History could not be loaded.');
    expect(page.text()).toContain('Sofea Aziz');
  });

  it('cannot approve a booking without a package', async () => {
    const undecided = {
      ...request,
      status: 'submitted' as const,
      agreedPackage: null,
      totalSen: null,
    };
    bookings.getRequest.mockResolvedValue(ok(undecided));
    const page = await open('/admin/bookings/r1');
    expect(page.button('Approve booking')!.disabled).toBe(true);
  });

  it('keeps the form and shows the new prices when a price has changed', async () => {
    bookings.createRequest.mockResolvedValue({ ok: false, error: 'price-changed' });
    const page = await open('/admin/customers/c1/bookings/new');
    await page.fill('eventName', 'Sanding');
    await page.fill('eventDate', '2090-09-12');
    await page.fill('venueName', 'Dewan Seri');
    await page.fill('expectedAttendance', '300');
    await page.fill('contactPhone', '0123456789');
    await page.pick('input[type="radio"]');
    await page.submit();
    expect(page.text()).toContain('A price has changed.');
    listPackages.mockResolvedValue(ok([{ ...contents, priceSen: 12900 }]));
    await page.click('Reload');
    expect(page.view().querySelector('app-booking-total .total')?.textContent).toContain('RM 129');
    expect(page.view().querySelector<HTMLInputElement>('[name="venueName"]')?.value).toBe(
      'Dewan Seri',
    );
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

  it('confirms the full total once the Admin has verified the payment', async () => {
    bookings.confirmPayment.mockResolvedValue(ok('e2'));
    const page = await open('/admin/bookings/r1');
    await page.fill('reference', ' REF-1 ');
    await page.fill('amount', '119');
    await page.submit();
    expect(page.text()).toContain('Confirm that you checked the payment.');
    expect(bookings.confirmPayment).not.toHaveBeenCalled();

    await page.pick('[name="verified"]');
    await page.submit();
    const payment = { amountSen: 11900, reference: 'REF-1', paidOn: todayInMalaysia() };
    expect(bookings.confirmPayment).toHaveBeenCalledExactlyOnceWith(request, payment, false);
    expect(page.text()).toContain('Payment confirmed.');
  });

  it('refuses a different amount and explains a repeated payment', async () => {
    bookings.confirmPayment.mockResolvedValue({ ok: false, error: 'payment-recorded' });
    const page = await open('/admin/bookings/r1');
    await page.fill('amount', '79');
    await page.fill('reference', 'REF-1');
    await page.pick('[name="verified"]');
    await page.submit();
    expect(page.text()).toContain('The payment must be exactly RM 119');
    expect(bookings.confirmPayment).not.toHaveBeenCalled();
    await page.fill('amount', '119');
    await page.submit();
    expect(page.text()).toContain('cannot be used again, also when its event was cancelled');
  });

  it('allows no other action while a payment is being confirmed', async () => {
    let finish!: (result: { ok: true; value: string }) => void;
    bookings.confirmPayment.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const page = await open('/admin/bookings/r1');
    await page.fill('amount', '119');
    await page.fill('reference', 'REF-1');
    await page.pick('[name="verified"]');
    await page.submit();
    for (const label of [
      'Correct details',
      'Change package',
      'Correct add-ons',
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
