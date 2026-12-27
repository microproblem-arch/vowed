import { Component, type Type } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RouterOutlet, provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { AuthService } from '../../core/auth/auth.service';
import { OwnBookingService } from '../payments/own-booking.service';
import { SettingsService } from '../settings/settings.service';
import { CoupleDashboardComponent } from './couple-dashboard.component';
import { CoupleEventDetailsComponent } from './couple-event-details.component';
import { CoupleEventService, type CoupleEvent } from './couple-event.service';
import { CoupleEventStore } from './couple-event.store';
import { CoupleEventsComponent } from './couple-events.component';
import { CoupleInvitationComponent } from './couple-invitation.component';
import { CouplePackageComponent } from './couple-package.component';
import { CoupleSharingComponent } from './couple-sharing.component';
import { CoupleWishesComponent } from './couple-wishes.component';

const draft: CoupleEvent = {
  id: 'e1',
  slug: null,
  eventName: 'Sanding',
  eventDate: '2090-09-12',
  stage: 'draft',
  packageName: 'Signature',
  features: ['invitation', 'qr', 'camera'],
  themes: ['ivory', 'glasshouse'],
  photoFilters: ['original'],
  uploadsEndOn: '2090-09-19',
  retentionEndsOn: '2090-10-12',
  printedInvitations: 20,
  brideName: 'Sofea',
  groomName: 'Irfan',
  startTime: '11:00',
  venueName: 'Dewan Seri',
  venueAddress: '',
  city: '',
  heading: '',
  welcomeMessage: '',
  theme: null,
  decoration: 'arch',
  language: 'ms',
  uploadsEnabled: true,
  wishesEnabled: true,
};
const published: CoupleEvent = {
  ...draft,
  slug: 'sofea-irfan-0123456789',
  stage: 'published',
  theme: 'ivory',
  welcomeMessage: 'Jemput datang',
};
const ok = <T>(value: T) => ({ ok: true as const, value });

/** Stands in for the portal layout, which provides the store. */
@Component({
  imports: [RouterOutlet],
  providers: [CoupleEventStore],
  template: '<router-outlet />',
})
class LayoutStub {}

describe('Couple event pages', () => {
  let stored: CoupleEvent[];
  const service = {
    listEvents: vi.fn<CoupleEventService['listEvents']>(),
    save: vi.fn<CoupleEventService['save']>(),
    publish: vi.fn<CoupleEventService['publish']>(),
    countActivity: vi.fn<CoupleEventService['countActivity']>(),
    listWishes: vi.fn<CoupleEventService['listWishes']>(),
  };

  const isPublishingEnabled = vi.fn<SettingsService['isPublishingEnabled']>();

  beforeEach(() => {
    sessionStorage.clear();
    isPublishingEnabled.mockReset().mockResolvedValue(ok(true));
    Object.values(service).forEach((method) => method.mockReset());
    service.listEvents.mockImplementation(async () => ok(stored));
    service.save.mockImplementation(async (id, changes) => {
      stored = stored.map((event) => (event.id === id ? { ...event, ...changes } : event));
      return ok(stored.find((event) => event.id === id)!);
    });
    service.publish.mockImplementation(async (id) => {
      stored = stored.map((event) =>
        event.id === id ? { ...event, stage: 'published', slug: published.slug } : event,
      );
      return ok(published.slug!);
    });
    service.countActivity.mockResolvedValue(ok({ guests: 12, photos: 34, wishes: 5 }));
    service.listWishes.mockResolvedValue(ok({ wishes: [], hasMore: false }));
    const page = (path: string, component: Type<unknown>) => ({ path, component });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          {
            path: 'couple',
            component: LayoutStub,
            children: [
              page('dashboard', CoupleDashboardComponent),
              page('events', CoupleEventsComponent),
              page('event', CoupleEventDetailsComponent),
              page('invitation', CoupleInvitationComponent),
              page('sharing', CoupleSharingComponent),
              page('wishes', CoupleWishesComponent),
              page('package', CouplePackageComponent),
            ],
          },
        ]),
        { provide: CoupleEventService, useValue: service },
        { provide: SettingsService, useValue: { isPublishingEnabled } },
        { provide: AuthService, useValue: { state: () => ({ status: 'signed-out' }) } },
        { provide: OwnBookingService, useValue: { listBookings: async () => ok([]) } },
      ],
    });
  });

  async function open(url: string, events: CoupleEvent[]) {
    stored = events;
    const harness = await RouterTestingHarness.create(`/couple/${url}`);
    const settle = () => harness.fixture.whenStable();
    await settle();
    const view = () => harness.fixture.nativeElement as HTMLElement;
    const button = (label: string) =>
      [...view().querySelectorAll('button')].find((item) => item.textContent?.trim() === label);
    return {
      view,
      button,
      text: () => view().textContent!.replace(/\s+/g, ' '),
      click: async (label: string) => {
        button(label)!.click();
        await settle();
      },
      type: async (name: string, value: string) => {
        const field = view().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
        await settle();
      },
      settle,
    };
  }

  it('shows the next step and progress of a draft', async () => {
    const page = await open('dashboard', [draft]);
    expect(page.text()).toContain('2 of 5 done');
    expect(page.view().querySelector('.hero a')?.getAttribute('href')).toBe('/couple/invitation');
    expect(service.countActivity).not.toHaveBeenCalled();
  });

  it('shows real guest numbers of a published event', async () => {
    const page = await open('dashboard', [published]);
    expect(page.text()).toContain('34');
    // The package has no wishes.
    expect(page.text()).not.toContain('Guest wishes 5');
  });

  it('opens the event that the couple chooses and remembers it', async () => {
    const second = { ...published, id: 'e2', eventName: 'Tandang', brideName: 'Aina' };
    const page = await open('events', [draft, second]);
    await page.click('Open event');
    await page.settle();
    expect(page.text()).toContain('Aina & Irfan');
    expect(sessionStorage.getItem('vowed.couple-event')).toBe('e2');
  });

  it('ignores a remembered event of another account', async () => {
    sessionStorage.setItem('vowed.couple-event', 'someone-else');
    const page = await open('event', [draft]);
    expect(page.view().querySelector<HTMLInputElement>('[name=brideName]')?.value).toBe('Sofea');
  });

  it('saves details, and keeps typing when the save fails', async () => {
    const page = await open('event', [draft]);
    await page.type('venueName', 'Dewan Baru');
    service.save.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    await page.click('Save details');
    expect(page.text()).toContain('No answer was received');
    expect(page.view().querySelector<HTMLInputElement>('[name=venueName]')?.value).toBe(
      'Dewan Baru',
    );

    await page.click('Save details');
    expect(service.save.mock.lastCall?.[1]).toMatchObject({ venueName: 'Dewan Baru' });
    expect(page.text()).toContain('Saved.');
  });

  it('does not let a published event lose a required detail', async () => {
    const page = await open('event', [published]);
    await page.type('groomName', ' ');
    await page.click('Save details');
    expect(page.text()).toContain('needs both names');
    expect(service.save).not.toHaveBeenCalled();
  });

  it('offers only the themes of the package, then saves and publishes after a confirmation', async () => {
    const page = await open('invitation', [draft]);
    expect(page.button('Rose')).toBeUndefined();
    expect(page.button('Publish invitation')).toBeUndefined();

    await page.click('Glasshouse');
    await page.type('welcomeMessage', 'Jemput datang');
    await page.click('Publish invitation');
    expect(service.publish).not.toHaveBeenCalled();
    await page.click('Yes, publish');
    await page.settle();

    expect(service.save.mock.lastCall?.[1]).toMatchObject({ theme: 'glasshouse' });
    expect(service.publish).toHaveBeenCalledWith('e1');
    const link = page.view().querySelector<HTMLInputElement>('[aria-label="Invitation link"]');
    expect(link?.value).toBe(`${location.origin}/e/${published.slug}`);
    expect(page.view().querySelector('app-qr-code path')?.getAttribute('d')).toMatch(/^M4 4h1/);
  });

  it('does not publish when saving fails', async () => {
    const page = await open('invitation', [{ ...draft, theme: 'ivory', welcomeMessage: 'Hi' }]);
    await page.type('welcomeMessage', 'Hello');
    await page.click('Publish invitation');
    service.save.mockResolvedValueOnce({ ok: false, error: 'closed' });
    await page.click('Yes, publish');
    expect(service.publish).not.toHaveBeenCalled();
    expect(page.text()).toContain('can no longer be changed');
  });

  it('lets a couple prepare and save, but not publish, while publishing is paused', async () => {
    isPublishingEnabled.mockResolvedValue(ok(false));
    const page = await open('invitation', [draft]);
    expect(page.text()).toContain('Publishing is temporarily unavailable');
    expect(page.text()).toContain('Choose a theme');
    await page.click('Ivory');
    await page.type('welcomeMessage', 'Jemput datang');
    await page.click('Save invitation');
    expect(service.save.mock.lastCall?.[1]).toMatchObject({ theme: 'ivory' });
    expect(page.view().querySelector('.phone')?.textContent).toContain('Jemput datang');
    expect(page.text()).toContain('Publishing is temporarily unavailable');
    expect(page.button('Publish invitation')).toBeUndefined();
  });

  it('explains a pause that started after the page was opened', async () => {
    const page = await open('invitation', [{ ...draft, theme: 'ivory', welcomeMessage: 'Hi' }]);
    service.publish.mockResolvedValue({ ok: false, error: 'publishing-paused' });
    await page.click('Publish invitation');
    await page.click('Yes, publish');
    expect(page.text()).toContain('Publishing is temporarily unavailable');
    expect(page.button('Yes, publish')).toBeUndefined();
    expect(page.button('Publish invitation')).toBeUndefined();
  });

  it('still offers publishing when the setting cannot be read, because the database decides', async () => {
    isPublishingEnabled.mockResolvedValue({ ok: false, error: 'unavailable' });
    const page = await open('invitation', [{ ...draft, theme: 'ivory', welcomeMessage: 'Hi' }]);
    expect(page.button('Publish invitation')?.disabled).toBe(false);
  });

  it('keeps the link and QR code of a published invitation while publishing is paused', async () => {
    isPublishingEnabled.mockResolvedValue(ok(false));
    const page = await open('invitation', [published]);
    expect(page.button('Copy link')).toBeTruthy();
    expect(page.view().querySelector('app-qr-code')).toBeTruthy();
    expect(page.text()).not.toContain('temporarily unavailable');
  });

  it('shows no QR code when the package has none', async () => {
    const page = await open('invitation', [{ ...published, features: ['invitation'] }]);
    expect(page.button('Copy link')).toBeTruthy();
    expect(page.view().querySelector('app-qr-code')).toBeNull();
  });

  it.each([
    ['cancelled', 'This event was cancelled.'],
    ['ended', 'This event ended on 12 October 2090.'],
  ] as const)('shows a %s event without its link or any way to change it', async (stage, note) => {
    const page = await open('invitation', [{ ...published, stage }]);
    expect(page.text()).toContain(note);
    expect(page.button('Copy link')).toBeUndefined();
    expect(page.button('Save invitation')).toBeUndefined();
    expect(page.view().querySelector('fieldset')?.disabled).toBe(true);
  });

  it('explains a draft whose sharing period has already ended', async () => {
    const page = await open('invitation', [{ ...draft, uploadsEndOn: '2020-01-01' }]);
    expect(page.text()).toContain('cannot be published');
  });

  it('switches uploads, and puts the switch back when saving fails', async () => {
    const page = await open('sharing', [published]);
    const control = page.view().querySelector<HTMLInputElement>('[name=uploadsEnabled]')!;
    service.save.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    control.click();
    await page.settle();
    expect(control.checked).toBe(true);

    control.click();
    await page.settle();
    expect(service.save.mock.lastCall).toEqual(['e1', { uploadsEnabled: false }]);
    expect(control.checked).toBe(false);
    // Wishes are not in this package.
    expect(page.view().querySelector<HTMLInputElement>('[name=wishesEnabled]')?.disabled).toBe(
      true,
    );
  });

  it.each([
    [20, true],
    [0, false],
  ])('shows %i printed invitations of the package: %s', async (printedInvitations, isShown) => {
    const { view } = await open('package', [{ ...draft, printedInvitations }]);
    const facts = view().querySelector('.facts')!.textContent!;
    expect(facts.includes('Printed invitations')).toBe(isShown);
    expect(facts).not.toContain('GB');
  });

  it('lists wishes a page at a time', async () => {
    const wish = (id: string) => ({ id, guestName: 'Mak Long', message: id, sentAt: '2026-12-22' });
    service.listWishes.mockResolvedValueOnce(ok({ wishes: [wish('first')], hasMore: true }));
    service.listWishes.mockResolvedValueOnce(ok({ wishes: [wish('second')], hasMore: false }));
    const page = await open('wishes', [published]);
    await page.click('Show more wishes');
    expect(page.text()).toMatch(/first.*second/);
    expect(service.listWishes.mock.lastCall).toEqual(['e1', wish('first')]);
  });
});
