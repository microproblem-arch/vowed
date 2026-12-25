import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { AddonDirectoryComponent } from './addon-directory.component';
import { AddonEditComponent } from './addon-edit.component';
import { AddonService, type Addon } from './addon.service';

const booth: Addon = {
  id: 'a1',
  name: 'Ice cream booth',
  description: 'At your venue',
  unitPriceSen: 45000,
  maxQuantity: 1,
  status: 'active',
};
const ok = <T>(value: T) => ({ ok: true as const, value });

describe('Admin add-on pages', () => {
  const service = {
    listAddons: vi.fn<AddonService['listAddons']>(),
    getAddon: vi.fn<AddonService['getAddon']>(),
    createAddon: vi.fn<AddonService['createAddon']>(),
    updateAddon: vi.fn<AddonService['updateAddon']>(),
  };

  beforeEach(() => {
    Object.values(service).forEach((method) => method.mockReset());
    service.listAddons.mockResolvedValue(ok([booth]));
    service.getAddon.mockResolvedValue(ok(booth));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/addons', component: AddonDirectoryComponent },
          { path: 'admin/addons/new', component: AddonEditComponent },
          { path: 'admin/addons/:addonId', component: AddonEditComponent },
        ]),
        { provide: AddonService, useValue: service },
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
      async fill(name: string, value: string) {
        const field = view().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
        await settle();
      },
      async click(selector: string) {
        view().querySelector<HTMLElement>(selector)!.click();
        await settle();
      },
    };
  }

  it('lists add-ons and retries after a failure', async () => {
    service.listAddons.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    const page = await open('/admin/addons');
    expect(page.view().querySelector('[role="alert"]')?.textContent).toContain('unavailable');
    await page.click('[role="alert"] button');
    expect(page.view().querySelector('tbody')?.textContent).toContain('RM 450');
  });

  it('creates an add-on that is not on sale yet, after explaining problems', async () => {
    service.createAddon.mockResolvedValue(ok(undefined));
    const page = await open('/admin/addons/new');
    await page.fill('name', ' Printed QR code ');
    await page.fill('price', '2.005');
    await page.fill('maxQuantity', '0');
    await page.click('[type="submit"]');
    expect(page.text()).toContain('Use at most two decimal places.');
    expect(page.text()).toContain('Enter a whole number, 1 or more.');
    expect(service.createAddon).not.toHaveBeenCalled();

    await page.fill('price', '2');
    await page.fill('maxQuantity', '100');
    await page.click('[type="submit"]');
    expect(service.createAddon).toHaveBeenCalledExactlyOnceWith({
      name: 'Printed QR code',
      description: '',
      unitPriceSen: 200,
      maxQuantity: 100,
      status: 'inactive',
    });
    expect(TestBed.inject(Router).url).toBe('/admin/addons');
    expect(page.view().querySelector('[role="status"]')?.textContent).toContain('Printed QR code');
  });

  it('takes an add-on off sale and keeps its other values', async () => {
    service.updateAddon.mockResolvedValue(ok(undefined));
    const page = await open('/admin/addons/a1');
    await page.click('[name="isActive"]');
    await page.click('[type="submit"]');
    const { id, ...values } = booth;
    expect(service.updateAddon).toHaveBeenCalledExactlyOnceWith(id, {
      ...values,
      status: 'inactive',
    });
  });

  it('keeps the form and explains a repeated name', async () => {
    service.updateAddon.mockResolvedValue({ ok: false, error: 'name-exists' });
    const page = await open('/admin/addons/a1');
    await page.click('[type="submit"]');
    expect(page.text()).toContain('already uses this name');
    expect(page.view().querySelector<HTMLInputElement>('[name="price"]')?.value).toBe('450');
  });
});
