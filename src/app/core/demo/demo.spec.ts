import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from '../../app.routes';
import { toAddonLines } from '../../features/addons/addon-validation';
import { BookingService } from '../../features/bookings/booking.service';
import { CoupleEventService } from '../../features/couple/couple-event.service';
import { CustomerService } from '../../features/customers/customer.service';
import { EventService } from '../../features/events/event.service';
import { OwnBookingService } from '../../features/payments/own-booking.service';
import { AuthService } from '../auth/auth.service';
import { DEMO_ACCESS } from './demo-access';
import { DEMO_ROLE_STORAGE_KEY } from './demo-auth.service';
import { DEMO_PROVIDERS as REAL_APP_PROVIDERS } from './demo-providers';
import { DEMO_PROVIDERS } from './demo-providers.demo';

describe('client demo build', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
    TestBed.configureTestingModule({ providers: [provideRouter(routes), ...DEMO_PROVIDERS] });
  });

  it('adds nothing to the real app', () => {
    expect(REAL_APP_PROVIDERS).toEqual([]);
  });

  it('offers both portals on the login page instead of the password form', async () => {
    const harness = await RouterTestingHarness.create('/login');
    const view = harness.routeNativeElement;
    const buttons = [...(view?.querySelectorAll('.demo-choices button') ?? [])];

    expect(buttons.map((button) => button.textContent?.trim())).toEqual([
      'View Couple demo',
      'View Admin demo',
    ]);
    expect(view?.querySelector('input[type="password"]')).toBeNull();
  });

  it('opens the Couple portal as the sample couple and keeps it for the tab', async () => {
    const harness = await RouterTestingHarness.create('/login');
    harness.routeNativeElement?.querySelector<HTMLButtonElement>('.demo-choices button')?.click();
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe('/couple/dashboard');
    expect(harness.routeNativeElement?.querySelector('.vw-eyebrow')?.textContent).toBe(
      'Assalamualaikum, Sofea Aziz',
    );
    expect(sessionStorage.getItem(DEMO_ROLE_STORAGE_KEY)).toBe('COUPLE');
  });

  it('keeps each demo account inside its own portal', async () => {
    TestBed.inject(DEMO_ACCESS).enter('COUPLE');
    await RouterTestingHarness.create('/admin');

    expect(TestBed.inject(Router).url).toBe('/login?access=denied');
  });

  it('lists sample customers for the Admin demo', async () => {
    TestBed.inject(DEMO_ACCESS).enter('ADMIN');
    const harness = await RouterTestingHarness.create('/admin/customers');
    await harness.fixture.whenStable();
    harness.detectChanges();

    expect(harness.routeNativeElement?.querySelectorAll('tbody tr').length).toBe(5);
  });

  it('lists sample packages for the Admin demo', async () => {
    TestBed.inject(DEMO_ACCESS).enter('ADMIN');
    const harness = await RouterTestingHarness.create('/admin/packages');
    await harness.fixture.whenStable();

    expect(harness.routeNativeElement?.querySelectorAll('tbody tr').length).toBe(4);
  });

  it('sends a sample booking with an add-on for review', async () => {
    const bookings = TestBed.inject(OwnBookingService);
    const [packages, addons] = await Promise.all([bookings.listPackages(), bookings.listAddons()]);
    const chosen = packages.ok ? packages.value[0] : undefined;
    const lines = toAddonLines(addons.ok ? addons.value : [], { 'demo-booth': 1 });
    const sent = await bookings.send({
      eventName: 'Nikah',
      eventDate: '2090-01-01',
      venueName: 'Dewan',
      expectedAttendance: 100,
      contactPhone: '60123456789',
      packageId: chosen!.id,
      addons: lines,
      totalSen: chosen!.priceSen + 45000,
    });
    const listed = await bookings.listBookings();
    expect(listed.ok && listed.value[0]).toMatchObject({
      id: sent.ok && sent.value,
      status: 'submitted',
      addons: lines,
    });
  });

  it('takes a sample booking from request to paid event', async () => {
    const bookings = TestBed.inject(BookingService);
    const listed = await bookings.listRequests({ customerId: 'c1' }, 0);
    const request = listed.ok ? listed.value.requests[0] : undefined;
    const payment = {
      amountSen: request!.totalSen!,
      reference: 'DEMO-1',
      paidOn: '2026-12-22',
    };

    const partial = { ...payment, amountSen: 1000 };
    expect(await bookings.confirmPayment(request!, partial, false)).toEqual({
      ok: false,
      error: 'amount-mismatch',
    });
    expect((await bookings.confirmPayment(request!, payment, false)).ok).toBe(true);
    const events = await bookings.listCustomerEvents('c1');
    expect(events.ok && events.value[0].eventName).toBe(request!.eventName);
    // The same event opens on the Admin event page.
    const booked = await TestBed.inject(EventService).getEvent(events.ok ? events.value[0].id : '');
    expect(booked.ok && booked.value.customerName).toBe('Sofea Aziz');
    const again = await bookings.closeRequest(request!.id, 'cancel', 'Too late');
    expect(again).toEqual({ ok: false, error: 'not-open' });
  });

  it('asks for a new approval after a changed total, like the database', async () => {
    const bookings = TestBed.inject(BookingService);
    const listed = await bookings.listRequests({ customerId: 'c1' }, 0);
    const { id, totalSen } = listed.ok ? listed.value.requests[0] : expect.fail();
    const read = async () => {
      const result = await bookings.getRequest(id);
      return result.ok ? result.value : expect.fail();
    };
    await bookings.correctAddons(id, []);
    const changed = await read();
    expect(changed).toMatchObject({
      status: 'submitted',
      approvedTotalSen: totalSen,
      customerUpdateNeeded: true,
    });
    const refused = { ok: false, error: 'customer-not-informed' };
    expect(await bookings.approveRequest(changed, false)).toEqual(refused);
    await bookings.approveRequest(changed, true);
    expect(await read()).toMatchObject({
      status: 'approved',
      approvedTotalSen: changed.totalSen,
      customerUpdateNeeded: false,
    });
  });

  it('sets up and publishes the sample draft of the Couple demo', async () => {
    const events = TestBed.inject(CoupleEventService);
    await events.save('sample-draft', { theme: 'ivory' });
    expect(await events.publish('sample-draft')).toEqual({ ok: true, value: 'sofea-irfan' });
    const listed = await events.listEvents();
    expect(listed.ok && listed.value[1]).toMatchObject({ stage: 'published', theme: 'ivory' });
  });

  it('groups the sample photos by guest for the Couple demo', async () => {
    TestBed.inject(DEMO_ACCESS).enter('COUPLE');
    const harness = await RouterTestingHarness.create('/couple/album');
    await harness.fixture.whenStable();
    const album = harness.routeNativeElement?.querySelector(
      'a[href="/couple/album/sample/Aisyah"]',
    );
    expect(album?.textContent).toContain('2 photos');
  });

  it('opens the sample invitation and treats any other event link as unavailable', async () => {
    const harness = await RouterTestingHarness.create('/e/najwa-farhan');
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toContain('Najwa');

    await harness.navigateByUrl('/e/sofea-irfan-0123456789');
    expect(TestBed.inject(Router).url).toBe('/event-unavailable');
  });

  it('signs out back to the login page', async () => {
    const auth = TestBed.inject(AuthService);
    TestBed.inject(DEMO_ACCESS).enter('ADMIN');

    expect(await auth.signOut()).toBe(true);
    expect(auth.state()).toEqual({ status: 'signed-out' });
    expect(sessionStorage.getItem(DEMO_ROLE_STORAGE_KEY)).toBeNull();
  });

  it('simulates customer changes without a backend', async () => {
    const customers = TestBed.inject(CustomerService);

    const duplicate = await customers.createCustomer({
      fullName: 'Someone',
      email: 'SOFEA@example.com',
    });
    const renamed = await customers.updateCustomerName('c1', 'Sofea Aziz Rahman');

    expect(duplicate).toEqual({ ok: false, error: { kind: 'email-exists' } });
    expect(renamed.ok && renamed.value.fullName).toBe('Sofea Aziz Rahman');
    expect(await customers.getCustomer('missing')).toEqual({
      ok: false,
      error: { kind: 'not-found' },
    });
  });
});
