import { TestBed } from '@angular/core/testing';
import { vi } from 'vitest';
import { LanguageService } from '../../core/i18n/language.service';
import type { AddonOption } from '../addons/addon.service';
import type { PublicPackage } from '../packages/package.service';
import { OwnBookingService } from '../payments/own-booking.service';
import { PublicOffersComponent } from './public-offers.component';

const signature: PublicPackage = {
  id: 'p1',
  name: 'Signature',
  description: 'For a full majlis',
  recommendedFor: 'Up to 500 guests',
  priceSen: 9900,
  promoPriceSen: 7950,
  uploadDays: 7,
  retentionDays: 30,
  // As an event from before the pause could still have it.
  features: ['invitation', 'qr', 'video', 'download'],
  themes: ['ivory', 'rose'],
  photoFilters: ['original', 'heritage'],
  storageGb: 5,
  printedInvitations: 20,
  badge: 'recommended',
  status: 'active',
};
const ok = <T>(value: T) => ({ ok: true as const, value });
const addon = (id: string, name: string, changes: Partial<AddonOption> = {}): AddonOption => ({
  id,
  name,
  description: '',
  unitPriceSen: 30000,
  maxQuantity: 1,
  group: null,
  lineName: name,
  ...changes,
});

describe('PublicOffersComponent', () => {
  const service = {
    listPackages: vi.fn<OwnBookingService['listPackages']>(),
    listAddons: vi.fn<OwnBookingService['listAddons']>(),
  };

  beforeEach(() => {
    localStorage.clear();
    service.listPackages.mockReset().mockResolvedValue(ok([signature]));
    service.listAddons
      .mockReset()
      .mockResolvedValue(
        ok([
          addon('a1', 'Printed QR', { description: 'A card', unitPriceSen: 200, maxQuantity: 50 }),
          addon('a2', 'Booth', { unitPriceSen: 45000 }),
        ]),
      );
    TestBed.configureTestingModule({
      providers: [{ provide: OwnBookingService, useValue: service }],
    });
  });

  async function show(number: string | null = '60100000000') {
    const fixture = TestBed.createComponent(PublicOffersComponent);
    fixture.componentRef.setInput('whatsappNumber', number);
    await fixture.whenStable();
    const view = fixture.nativeElement as HTMLElement;
    return { fixture, view, text: () => view.textContent!.replace(/\s+/g, ' ') };
  }

  it('shows each package with its current price, and the normal one during a promotion', async () => {
    const { view, text } = await show();
    expect(view.querySelector('.amount')?.textContent).toBe('RM 79.50');
    expect(text()).toContain('Normally RM 99');
    expect(text()).toContain('Recommended');
    expect(text()).toContain('30 days after the event');
    expect(text()).toContain('Ivory, Rose');
  });

  it('never mentions videos or downloads', async () => {
    const { view, text } = await show();
    const features = [...view.querySelectorAll('.included li')].map((item) =>
      item.textContent!.trim(),
    );
    expect(features).toEqual(['20 printed invitations', 'Digital invitation', 'QR code']);
    expect(text()).not.toMatch(/video|download/i);
  });

  it('shows add-ons with the price and the quantity that can be ordered', async () => {
    const { view } = await show();
    const [printed, booth] = [...view.querySelectorAll('.addon-price')].map((item) =>
      item.textContent!.replace(/\s+/g, ' ').trim(),
    );
    expect(printed).toBe('RM 2 each, up to 50');
    expect(booth).toBe('RM 450');
  });

  it('leaves out printed invitations on the card when there are none', async () => {
    service.listPackages.mockResolvedValue(ok([{ ...signature, printedInvitations: 0 }]));
    const { view } = await show();
    expect(view.querySelector('.package')!.textContent).not.toMatch(/printed/i);
  });

  it.each([
    ['en', '5 GB of photo storage', '20 printed invitations', 'None'],
    ['ms', 'Storan gambar 5 GB', '20 jemputan bercetak', 'Tiada'],
  ] as const)(
    'shows the storage limit in the comparison only, in %s',
    async (language, storage, printed, none) => {
      TestBed.inject(LanguageService).choose(language);
      service.listPackages.mockResolvedValue(
        ok([signature, { ...signature, id: 'p2', name: 'Intimate', printedInvitations: 0 }]),
      );
      const { view } = await show();
      const cards = view.querySelector('.packages')!.textContent!;
      expect(cards).toContain(printed);
      expect(cards).not.toMatch(/GB|storage|storan/i);
      const comparison = view.querySelector('details')!;
      expect(comparison.open).toBe(false);
      const rows = [...comparison.querySelectorAll('tbody tr')].map((row) =>
        [...row.querySelectorAll('td')].map((cell) => cell.textContent!.trim()),
      );
      expect(rows).toContainEqual(['RM 79.50', 'RM 79.50']);
      expect(rows).toContainEqual(['20', none]);
      expect(rows).toContainEqual([storage, storage]);
    },
  );

  it('lists a service once, with its options and prices', async () => {
    const booth = { id: 'g1', name: 'Ice cream booth', description: 'At your venue' };
    service.listAddons.mockResolvedValue(
      ok([
        addon('a50', '50 servings', { group: booth }),
        addon('a100', '100 servings', { group: booth, unitPriceSen: 45000 }),
        addon('sign', 'Acrylic sign'),
      ]),
    );
    const { view } = await show();
    const [booths, sign, ...others] = view.querySelectorAll('.addon');
    expect(booths.querySelector('b')!.textContent).toBe('Ice cream booth');
    expect(booths.textContent).toContain('At your venue');
    expect(booths.textContent).toContain('Choose one');
    const options = [...booths.querySelectorAll('.options li')].map((item) =>
      [...item.children].map((part) => part.textContent!.trim()),
    );
    expect(options).toEqual([
      ['50 servings', 'RM 300'],
      ['100 servings', 'RM 450'],
    ]);
    expect(sign.querySelector('b')!.textContent).toBe('Acrylic sign');
    expect(others).toEqual([]);
  });

  it('asks about the chosen package on WhatsApp, in the chosen language', async () => {
    const { fixture, view } = await show();
    const message = () =>
      new URL(view.querySelector<HTMLAnchorElement>('a.ask')!.href).searchParams.get('text');
    expect(message()).toContain('the Signature package');
    TestBed.inject(LanguageService).choose('ms');
    await fixture.whenStable();
    expect(message()).toContain('pakej Signature');
  });

  it('still shows prices without a WhatsApp number', async () => {
    const { view, text } = await show(null);
    expect(view.querySelector('a.ask')).toBeNull();
    expect(text()).toContain('RM 79.50');
  });

  it('shows no half offer when a list fails, and can try again', async () => {
    service.listAddons.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    const { fixture, view, text } = await show();
    expect(text()).toContain('could not be loaded');
    expect(text()).not.toContain('Signature');
    view.querySelector('button')!.click();
    await fixture.whenStable();
    expect(text()).toContain('Signature');
  });

  it('invites a question when nothing is on sale, and leaves out the add-ons heading', async () => {
    service.listPackages.mockResolvedValue(ok([]));
    service.listAddons.mockResolvedValue(ok([]));
    const { view, text } = await show();
    expect(text()).toContain('No packages are listed');
    expect(view.querySelector('.addons-head')).toBeNull();
  });
});
