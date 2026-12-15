import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { routes } from './app.routes';

describe('Vowed application routes', () => {
  beforeEach(() => {
    TestBed.configureTestingModule({ providers: [provideRouter(routes)] });
  });

  it('opens the public homepage with a link to the existing guest demo', async () => {
    const harness = await RouterTestingHarness.create('/');
    const view = harness.routeNativeElement;

    expect(view?.querySelector('h1')?.textContent).toContain('Your wedding');
    expect(view?.querySelector('a[href="/e/najwa-farhan/guest"]')).toBeTruthy();
  });

  it.each([
    ['/admin', '/admin/dashboard', 'Admin portal', 'Dashboard'],
    ['/admin/customers', '/admin/customers', 'Admin portal', 'Customers'],
    ['/couple', '/couple/dashboard', 'Couple portal', 'Dashboard'],
    ['/couple/wishes', '/couple/wishes', 'Couple portal', 'Guest wishes'],
  ])('opens %s with the correct portal navigation', async (url, resolvedUrl, portal, title) => {
    const harness = await RouterTestingHarness.create(url);
    const view = harness.routeNativeElement;

    expect(TestBed.inject(Router).url).toBe(resolvedUrl);
    expect(view?.querySelector('h1')?.textContent).toBe(title);
    expect(
      view?.querySelector(`nav[aria-label="${portal}"] [aria-current="page"]`)?.textContent?.trim(),
    ).toBe(title);
    expect(view?.textContent).toContain('Layout preview');
  });

  it('renders the login form fields with native validation', async () => {
    const harness = await RouterTestingHarness.create('/login');
    const view = harness.routeNativeElement;

    expect(view?.querySelector('form input[type="email"][required]')).toBeTruthy();
    expect(view?.querySelector('form input[type="password"][required]')).toBeTruthy();
    expect(view?.querySelector('button[type="submit"]')?.textContent).toBe('Log in');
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
