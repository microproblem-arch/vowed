import { signal, type WritableSignal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { routes } from './app.routes';
import { AuthService, type ReadyAuthState } from './core/auth/auth.service';
import type { PortalRole } from './core/auth/portal-role';
import { CustomerService } from './features/customers/customer.service';

describe('Vowed application routes', () => {
  let authState: WritableSignal<ReadyAuthState>;
  const signOut = vi.fn<() => Promise<boolean>>();

  beforeEach(() => {
    authState = signal<ReadyAuthState>({ status: 'signed-out' });
    signOut.mockReset();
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
          provide: CustomerService,
          useValue: {
            listCustomers: () =>
              Promise.resolve({ ok: true, value: { customers: [], hasNextPage: false } }),
            getCustomer: () => Promise.resolve({ ok: false, error: { kind: 'not-found' } }),
          },
        },
      ],
    });
  });

  it('opens the public homepage with a link to the existing guest demo', async () => {
    const harness = await RouterTestingHarness.create('/');
    const view = harness.routeNativeElement;

    expect(view?.querySelector('h1')?.textContent).toContain('Your wedding');
    expect(view?.querySelector('a[href="/e/najwa-farhan/guest"]')).toBeTruthy();
  });

  it.each<[string, string, string, string, PortalRole]>([
    ['/admin', '/admin/dashboard', 'Admin portal', 'Dashboard', 'ADMIN'],
    ['/admin/events', '/admin/events', 'Admin portal', 'Events', 'ADMIN'],
    ['/couple/wishes', '/couple/wishes', 'Couple portal', 'Guest wishes', 'COUPLE'],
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
      expect(view?.textContent).toContain('Layout preview');
    },
  );

  it('opens the Couple dashboard, labelled as sample figures, for a Couple account', async () => {
    authState.set({
      status: 'authorized',
      profile: { fullName: 'Couple Fixture', role: 'COUPLE' },
    });
    const harness = await RouterTestingHarness.create('/couple');
    const view = harness.routeNativeElement;

    expect(TestBed.inject(Router).url).toBe('/couple/dashboard');
    expect(view?.querySelector('h1')?.textContent).toBe('Dashboard');
    expect(
      view
        ?.querySelector('nav[aria-label="Couple portal"] [aria-current="page"]')
        ?.textContent?.trim(),
    ).toBe('Dashboard');
    expect(view?.textContent).toContain('Sample figures');
    expect(view?.textContent).toContain('Couple Fixture');
  });

  it.each(['/admin/customers', '/admin/customers/fixture-id'])(
    'opens %s for an Admin under the Customers navigation item',
    async (url) => {
      authState.set({
        status: 'authorized',
        profile: { fullName: 'Admin Fixture', role: 'ADMIN' },
      });
      const harness = await RouterTestingHarness.create(url);
      const navigation = harness.routeNativeElement?.querySelector(
        'nav[aria-label="Admin portal"]',
      );

      expect(TestBed.inject(Router).url).toBe(url);
      expect(navigation?.querySelector('[aria-current="page"]')?.textContent?.trim()).toBe(
        'Customers',
      );
      expect(navigation?.textContent).not.toContain('Customer details');
    },
  );

  it.each(['/admin/customers', '/admin/customers/fixture-id', '/couple/wishes'])(
    'sends an anonymous visitor from %s to login',
    async (url) => {
      await RouterTestingHarness.create(url);
      expect(TestBed.inject(Router).url).toBe('/login');
    },
  );

  it.each<[string, PortalRole]>([
    ['/admin/customers', 'COUPLE'],
    ['/admin/customers/fixture-id', 'COUPLE'],
    ['/couple/wishes', 'ADMIN'],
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
    harness.routeNativeElement?.querySelector('button')?.click();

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

  it.each([
    '/e/najwa-farhan',
    '/e/najwa-farhan/guest',
    '/e/najwa-farhan/guest/gallery',
    '/e/najwa-farhan/guest/album',
    '/e/najwa-farhan/guest/wishes',
  ])('keeps %s on its own route outside the public layout', async (url) => {
    const harness = await RouterTestingHarness.create(url);

    expect(TestBed.inject(Router).url).toBe(url);
    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Najwa & Farhan');
    expect(harness.routeNativeElement?.querySelector('.public-layout')).toBeNull();
  });

  it('shows a page-not-found screen for an unknown route', async () => {
    const harness = await RouterTestingHarness.create('/admin/no-such-page');

    expect(harness.routeNativeElement?.querySelector('h1')?.textContent).toBe('Page not found');
    expect(harness.routeNativeElement?.querySelector('main a[href="/"]')?.textContent).toBe(
      'Back to home',
    );
  });
});
