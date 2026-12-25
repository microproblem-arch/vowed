import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from './app.routes';
import { AuthService, type ReadyAuthState } from './core/auth/auth.service';
import type { PortalRole } from './core/auth/portal-role';
import { AddonService } from './features/addons/addon.service';
import { BookingService } from './features/bookings/booking.service';
import { CoupleAlbumService } from './features/couple/couple-album.service';
import { CoupleEventService } from './features/couple/couple-event.service';
import { CustomerService } from './features/customers/customer.service';
import { EventService } from './features/events/event.service';
import { GUEST_API, GuestProblem } from './features/guest/guest-api';
import { PackageService } from './features/packages/package.service';
import { OwnBookingService } from './features/payments/own-booking.service';
import { SettingsService } from './features/settings/settings.service';

describe('Vowed application routes', () => {
  let authState: WritableSignal<ReadyAuthState>;
  let whatsappNumber: string | null;
  const signOut = vi.fn<() => Promise<boolean>>();
  let guestProblem: GuestProblem;

  beforeEach(() => {
    authState = signal<ReadyAuthState>({ status: 'signed-out' });
    whatsappNumber = null;
    signOut.mockReset();
    guestProblem = 'event-unavailable';
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [
        provideRouter(routes),
        {
          provide: AuthService,
          useValue: {
            state: authState.asReadonly(),
            whenReady: () => Promise.resolve(authState()),
            signOut,
          },
        },
        {
          provide: GUEST_API,
          useValue: { getInvitation: async () => ({ ok: false, problem: guestProblem }) },
        },
        {
          provide: CoupleAlbumService,
          useValue: {
            getGuestName: async () => 'Aina',
            listPhotos: async () => ({ photos: [], hasMore: false }),
          },
        },
        {
          provide: CoupleEventService,
          useValue: { listEvents: async () => ({ ok: true, value: [] }) },
        },
        {
          provide: CustomerService,
          useValue: {
            listCustomers: () =>
              Promise.resolve({ ok: true, value: { customers: [], hasNextPage: false } }),
            getCustomer: () => Promise.resolve({ ok: false, error: { kind: 'not-found' } }),
          },
        },
        {
          provide: BookingService,
          useValue: {
            listRequests: async () => ({ ok: true, value: { requests: [], hasNextPage: false } }),
            getRequest: async () => ({ ok: false, error: 'not-found' }),
            listCustomerEvents: async () => ({ ok: true, value: [] }),
            listPayments: async () => ({ ok: true, value: [] }),
          },
        },
        {
          provide: EventService,
          useValue: {
            listEvents: async () => ({ ok: true, value: { events: [], hasNextPage: false } }),
            getEvent: async () => ({ ok: false, error: 'not-found' }),
            listPurchases: async () => ({ ok: true, value: [] }),
            listHistory: async () => ({ ok: true, value: [] }),
          },
        },
        {
          provide: OwnBookingService,
          useValue: {
            listBookings: async () => ({ ok: true, value: [] }),
            listPackages: async () => ({ ok: true, value: [] }),
            listAddons: async () => ({ ok: true, value: [] }),
          },
        },
        {
          provide: AddonService,
          useValue: {
            listAddons: async () => ({ ok: true, value: [] }),
            getAddon: async () => ({ ok: false, error: 'not-found' }),
          },
        },
        {
          provide: SettingsService,
          useValue: { getWhatsappNumber: async () => ({ ok: true, value: whatsappNumber }) },
        },
        {
          provide: PackageService,
          useValue: {
            listPackages: async () => ({ ok: true, value: [] }),
            getPackage: async () => ({ ok: false, error: 'not-found' }),
          },
        },
      ],
    });
  });

  it('opens the public homepage with a link to the sample wedding invitation', async () => {
    const harness = await RouterTestingHarness.create('/');
    const view = harness.routeNativeElement;

    expect(view?.querySelector('h1')?.textContent).toContain('in one album.');
    expect(view?.querySelector('a[href="/e/najwa-farhan"]')).toBeTruthy();
  });

  it('offers no enquiry link until an Admin has entered the WhatsApp number', async () => {
    const harness = await RouterTestingHarness.create('/');
    await harness.fixture.whenStable();
    const view = harness.routeNativeElement;

    expect(view?.querySelector('a[href^="https://wa.me/"]')).toBeNull();
    expect(view?.querySelector('#packages button')?.hasAttribute('disabled')).toBe(true);
    expect(view?.querySelector('#packages')?.textContent).toContain('not available at the moment');
  });

  it('links enquiries to the WhatsApp number, with a message in the chosen language', async () => {
    whatsappNumber = '60100000000';
    const harness = await RouterTestingHarness.create('/');
    await harness.fixture.whenStable();
    const view = harness.routeNativeElement;
    const enquiry = () =>
      new URL(view!.querySelector<HTMLAnchorElement>('#packages a[href^="https://wa.me/"]')!.href);

    expect(enquiry().pathname).toBe('/60100000000');
    expect(enquiry().searchParams.get('text')).toContain('I would like to ask about Vowed');
    expect(view?.querySelector('footer a[href^="https://wa.me/"]')?.textContent).toContain(
      '+60100000000',
    );

    view?.querySelector<HTMLButtonElement>('app-language-switch button[lang="ms"]')?.click();
    await harness.fixture.whenStable();
    expect(enquiry().searchParams.get('text')).toContain('saya ingin bertanya');
  });

  it('opens the public site in English and switches it to Bahasa Melayu', async () => {
    const harness = await RouterTestingHarness.create('/');
    const view = harness.routeNativeElement;
    const malay = view?.querySelector<HTMLButtonElement>('app-language-switch button[lang="ms"]');

    expect(view?.querySelector('.public-layout nav a')?.textContent?.trim()).toBe('How it works');

    malay?.click();
    await harness.fixture.whenStable();

    expect(view?.querySelector('h1')?.textContent).toContain('dalam satu album.');
    expect(view?.querySelector('.public-layout nav a')?.textContent?.trim()).toBe(
      'Cara ia berfungsi',
    );
  });

  it.each<[string, string, string, string, PortalRole]>([
    ['/admin', '/admin/dashboard', 'Admin portal', 'Dashboard', 'ADMIN'],
  ])(
    'opens %s with the correct portal navigation',
    async (url, resolvedUrl, portal, title, role) => {
      authState.set({ status: 'authorized', profile: { fullName: 'Account Fixture', role } });
      const harness = await RouterTestingHarness.create(url);
      const view = harness.routeNativeElement;

      expect(TestBed.inject(Router).url).toBe(resolvedUrl);
      expect(view?.querySelector('h1')?.textContent).toBe(title);
      expect(
        view
          ?.querySelector(`nav[aria-label="${portal}"] [aria-current="page"]`)
          ?.textContent?.trim(),
      ).toBe(title);
      expect(view?.querySelector('app-sample-badge')).toBeTruthy();
    },
  );

  it.each<[string, string, string]>([
    ['/couple/events', 'My events', 'My events'],
    ['/couple/bookings', 'Bookings and payment', 'Bookings and payment'],
    ['/couple/bookings/new', 'Bookings and payment', 'Tell us about your event'],
    ['/couple/account', 'Account settings', 'Account settings'],
  ])('opens %s under the Couple item "%s"', async (url, navItem, heading) => {
    authState.set({
      status: 'authorized',
      profile: { fullName: 'Couple Fixture', role: 'COUPLE' },
    });
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    const view = harness.routeNativeElement;

    expect(TestBed.inject(Router).url).toBe(url);
    expect(view?.querySelector('h1')?.textContent).toBe(heading);
    expect(
      view
        ?.querySelector('nav[aria-label="Couple portal"] [aria-current="page"]')
        ?.textContent?.trim(),
    ).toBe(navItem);
    expect(view?.querySelector('app-sample-badge')).toBeNull();
  });

  it.each([
    ['/couple/event', 'Event details'],
    ['/couple/invitation', 'Invitation'],
    ['/couple/album', 'Guest album'],
    ['/couple/album/event-id/guest-id', 'Aina'],
    ['/couple/wishes', 'Guest wishes'],
    ['/couple/package', 'Your package'],
    ['/couple/sharing', 'Guest sharing'],
  ])('opens %s without sample data for a customer without events', async (url, heading) => {
    authState.set({ status: 'authorized', profile: { fullName: 'Couple', role: 'COUPLE' } });
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    const view = harness.routeNativeElement;

    expect(TestBed.inject(Router).url).toBe(url);
    expect(view?.querySelector('h1')?.textContent).toBe(heading);
    expect(view?.querySelector('app-sample-badge')).toBeNull();
    // Pages about an event are listed only when there is one.
    expect(view?.querySelector('nav a[href="/couple/event"]')).toBeNull();
  });

  it('opens the Couple dashboard for a customer without events', async () => {
    authState.set({
      status: 'authorized',
      profile: { fullName: 'Couple Fixture', role: 'COUPLE' },
    });
    const harness = await RouterTestingHarness.create('/couple');
    await harness.fixture.whenStable();
    const view = harness.routeNativeElement;

    expect(TestBed.inject(Router).url).toBe('/couple/dashboard');
    expect(view?.querySelector('main')?.textContent).toContain('You have no events yet.');
    expect(view?.querySelector('main a[href="/couple/bookings/new"]')).toBeTruthy();
    expect(
      view
        ?.querySelector('nav[aria-label="Couple portal"] [aria-current="page"]')
        ?.textContent?.trim(),
    ).toBe('Dashboard');
    expect(view?.querySelector('app-sample-badge')).toBeNull();
    expect(view?.querySelector('main .vw-eyebrow')?.textContent).toBe(
      'Assalamualaikum, Couple Fixture',
    );
  });

  it.each(['/test-bank/payment-id', '/couple/payments/payment-id'])(
    'no longer has the simulated payment page %s',
    async (url) => {
      authState.set({ status: 'authorized', profile: { fullName: 'Couple', role: 'COUPLE' } });
      const harness = await RouterTestingHarness.create(url);
      expect(harness.routeNativeElement?.textContent).toContain('not found');
    },
  );

  it.each([
    '/admin/customers',
    '/admin/customers/fixture-id',
    '/admin/customers/fixture-id/bookings',
    '/admin/customers/fixture-id/bookings/new',
  ])('opens %s for an Admin under the Customers navigation item', async (url) => {
    authState.set({
      status: 'authorized',
      profile: { fullName: 'Admin Fixture', role: 'ADMIN' },
    });
    const harness = await RouterTestingHarness.create(url);
    const navigation = harness.routeNativeElement?.querySelector('nav[aria-label="Admin portal"]');

    expect(TestBed.inject(Router).url).toBe(url);
    expect(navigation?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe(
      'Customers',
    );
    expect(navigation?.textContent).not.toContain('Customer details');
    expect(navigation?.textContent).not.toContain('Event bookings');
  });

  it.each([
    ['/admin/bookings', 'Bookings'],
    ['/admin/bookings/request-id', 'Bookings'],
    ['/admin/events', 'Events'],
    ['/admin/events/event-id', 'Events'],
    ['/admin/packages', 'Packages'],
    ['/admin/packages/new', 'Packages'],
    ['/admin/packages/package-id', 'Packages'],
    ['/admin/addons', 'Add-ons'],
    ['/admin/addons/new', 'Add-ons'],
    ['/admin/addons/addon-id', 'Add-ons'],
    ['/admin/settings', 'Settings'],
  ])('opens %s with real data under the Admin item "%s"', async (url, navItem) => {
    authState.set({ status: 'authorized', profile: { fullName: 'Admin Fixture', role: 'ADMIN' } });
    const harness = await RouterTestingHarness.create(url);
    const view = harness.routeNativeElement;

    expect(TestBed.inject(Router).url).toBe(url);
    expect(view?.querySelector('nav [aria-current="page"]')?.textContent?.trim()).toBe(navItem);
    expect(view?.querySelector('app-sample-badge')).toBeNull();
  });

  it.each<[string, string, string, PortalRole]>([
    ['/admin/storage', 'Admin portal', 'Storage monitoring', 'ADMIN'],
  ])(
    'opens %s, labelled as sample data, under the %s item "%s"',
    async (url, portal, navItem, role) => {
      authState.set({ status: 'authorized', profile: { fullName: 'Account Fixture', role } });
      const harness = await RouterTestingHarness.create(url);
      const view = harness.routeNativeElement;

      expect(TestBed.inject(Router).url).toBe(url);
      expect(
        view
          ?.querySelector(`nav[aria-label="${portal}"] [aria-current="page"]`)
          ?.textContent?.trim(),
      ).toBe(navItem);
      expect(view?.querySelector('app-sample-badge')).toBeTruthy();
    },
  );

  it.each(['/admin/customers', '/admin/customers/fixture-id', '/admin/packages', '/couple/wishes'])(
    'sends an anonymous visitor from %s to login',
    async (url) => {
      await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe('/login');
    },
  );

  it.each<[string, PortalRole]>([
    ['/admin/customers', 'COUPLE'],
    ['/admin/customers/fixture-id', 'COUPLE'],
    ['/admin/packages', 'COUPLE'],
    ['/admin/events/event-id', 'COUPLE'],
    ['/couple/wishes', 'ADMIN'],
    ['/couple/package', 'ADMIN'],
  ])('denies cross-role access to %s', async (url, role) => {
    authState.set({ status: 'authorized', profile: { fullName: 'Account Fixture', role } });
    const harness = await RouterTestingHarness.create(url);
    expect(TestBed.inject(Router).url).toBe('/login?access=denied');
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      'denied',
    );
  });

  it('denies portal access for a signed-in identity without a valid profile', async () => {
    authState.set({ status: 'denied' });
    await RouterTestingHarness.create('/couple/dashboard');
    expect(TestBed.inject(Router).url).toBe('/login?access=denied');
  });

  it('returns to login with a status if local logout succeeds before server revocation fails', async () => {
    authState.set({
      status: 'authorized',
      profile: { fullName: 'Account Fixture', role: 'ADMIN' },
    });
    signOut.mockImplementation(async () => {
      authState.set({ status: 'signed-out' });
      return false;
    });
    const harness = await RouterTestingHarness.create('/admin/dashboard');
    harness.routeNativeElement
      ?.querySelector<HTMLButtonElement>('button[aria-label="Log out"]')
      ?.click();

    await vi.waitFor(() => expect(TestBed.inject(Router).url).toBe('/login?logout=unconfirmed'));
    expect(harness.routeNativeElement?.querySelector('[role="alert"]')?.textContent).toContain(
      'Browser logout completed',
    );
  });

  it('opens account activation publicly from an invitation link', async () => {
    const url = '/activate-account?token_hash=token-fixture&type=invite';
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();

    expect(TestBed.inject(Router).url).toBe(url);
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Set your password');
    expect(harness.routeNativeElement?.querySelector('.public-layout')).toBeNull();
  });

  it('renders the login form fields with native validation', async () => {
    const harness = await RouterTestingHarness.create('/login');
    const view = harness.routeNativeElement;

    expect(view?.querySelector('form input[type="email"][required]')).toBeTruthy();
    expect(view?.querySelector('form input[type="password"][required]')).toBeTruthy();
    expect(view?.querySelector('button[type="submit"]')?.textContent?.trim()).toBe('Log in');
  });

  describe('guest journey', () => {
    async function enterName(harness: RouterTestingHarness, name: string): Promise<void> {
      const input =
        harness.routeNativeElement?.querySelector<HTMLInputElement>('input[name="name"]');
      input!.value = name;
      input!.dispatchEvent(new Event('input'));
      harness.routeNativeElement?.querySelector('form')?.dispatchEvent(new Event('submit'));
      await harness.fixture.whenStable();
    }

    it('opens the invitation from the event link, outside the public layout', async () => {
      const harness = await RouterTestingHarness.create('/e/najwa-farhan');
      const view = harness.routeNativeElement;

      expect(TestBed.inject(Router).url).toBe('/e/najwa-farhan');
      expect(view?.querySelector('h1')?.textContent).toMatch(/Najwa\s*&\s*Farhan/);
      expect(view?.querySelector('a[href="/e/najwa-farhan/name"]')).toBeTruthy();
      expect(view?.querySelector('.public-layout')).toBeNull();
    });

    it('explains that an ended, cancelled or unknown event is not available', async () => {
      const harness = await RouterTestingHarness.create('/e/no-such-wedding');
      const view = harness.routeNativeElement;

      expect(TestBed.inject(Router).url).toBe('/event-unavailable');
      expect(view?.querySelector('h1')?.textContent).toBe('Majlis ini tidak tersedia');
      expect(view?.querySelector('app-guest-event-status button')).toBeNull();
    });

    it('offers to try again when the event cannot be loaded', async () => {
      guestProblem = 'connection';
      const harness = await RouterTestingHarness.create('/e/some-wedding/wish');
      const view = harness.routeNativeElement;

      expect(TestBed.inject(Router).url).toBe('/connection-problem');
      expect(view?.querySelector('app-guest-event-status button')?.textContent?.trim()).toBe(
        'Cuba lagi',
      );
    });

    it('lets a guest who already joined continue without giving their name again', async () => {
      const harness = await RouterTestingHarness.create('/e/najwa-farhan/name');
      await enterName(harness, 'Aina');
      await harness.navigateByUrl('/e/najwa-farhan');
      const link = harness.routeNativeElement?.querySelector('a[href="/e/najwa-farhan/home"]');

      expect(link?.textContent?.trim()).toBe('Teruskan sebagai Aina');
    });

    it.each(['home', 'camera', 'gallery', 'album', 'wish', 'uploads-closed'])(
      'asks for the guest name before opening /e/najwa-farhan/%s',
      async (page) => {
        await RouterTestingHarness.create(`/e/najwa-farhan/${page}`);
        expect(TestBed.inject(Router).url).toBe('/e/najwa-farhan/name');
      },
    );

    it('opens the guest home after the guest enters a name', async () => {
      const harness = await RouterTestingHarness.create('/e/najwa-farhan/name');
      await enterName(harness, '  Aina  ');

      expect(TestBed.inject(Router).url).toBe('/e/najwa-farhan/home');
      expect(harness.routeNativeElement?.textContent).toContain('Hai, Aina');
      expect(
        harness.routeNativeElement?.querySelector('a[href="/e/najwa-farhan/camera"]'),
      ).toBeTruthy();
    });

    it('shows the event in the language the couple chose until the guest switches', async () => {
      const harness = await RouterTestingHarness.create('/e/najwa-farhan');
      const view = harness.routeNativeElement;

      expect(view?.textContent).toContain('Sertai & kongsi kenangan');
      expect(document.title).toBe('Vowed | Jemputan perkahwinan');

      view?.querySelector<HTMLButtonElement>('button[lang="en"]')?.click();
      await harness.fixture.whenStable();

      expect(view?.textContent).toContain('Join & share memories');
      expect(view?.querySelector('button[lang="en"]')?.getAttribute('aria-pressed')).toBe('true');
      expect(localStorage.getItem('vowed.language')).toBe('en');
    });

    it('opens an English event in English', async () => {
      const harness = await RouterTestingHarness.create('/e/amir-aisyah');
      expect(harness.routeNativeElement?.textContent).toContain('Join & share memories');
    });

    it('keeps a guest’s language choice on another event', async () => {
      localStorage.setItem('vowed.language', 'ms');
      const harness = await RouterTestingHarness.create('/e/amir-aisyah');
      expect(harness.routeNativeElement?.textContent).toContain('Sertai & kongsi kenangan');
    });
  });

  it('shows a page-not-found screen for an unknown route', async () => {
    const harness = await RouterTestingHarness.create('/admin/no-such-page');

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Page not found');
    expect(harness.routeNativeElement?.querySelector('main a[href="/"]')?.textContent).toBe(
      'Back to home',
    );
  });
});
