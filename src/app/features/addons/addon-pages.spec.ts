import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { AddonDirectoryComponent } from './addon-directory.component';
import { AddonEditComponent } from './addon-edit.component';
import { AddonGroupEditComponent } from './addon-group-edit.component';
import { AddonService, type Addon, type AddonGroup } from './addon.service';

const booth: Addon = {
  id: 'a1',
  name: 'Ice cream booth',
  description: 'At your venue',
  unitPriceSen: 45000,
  maxQuantity: 1,
  status: 'active',
  group: null,
  lineName: 'Ice cream booth',
  displayOrder: 0,
};
const dessert: AddonGroup = {
  id: 'g1',
  name: 'Dessert table',
  description: 'At your venue',
  displayOrder: 1,
};
const large: Addon = {
  ...booth,
  id: 'a2',
  name: '200 servings',
  group: dessert,
  lineName: 'Dessert table: 200 servings',
  displayOrder: 2,
};
const small: Addon = {
  ...large,
  id: 'a3',
  name: '50 servings',
  lineName: 'Dessert table: 50 servings',
  displayOrder: 1,
};
const ok = <T>(value: T) => ({ ok: true as const, value });

describe('Admin add-on pages', () => {
  const service = {
    listAddons: vi.fn<AddonService['listAddons']>(),
    getAddon: vi.fn<AddonService['getAddon']>(),
    createAddon: vi.fn<AddonService['createAddon']>(),
    updateAddon: vi.fn<AddonService['updateAddon']>(),
    listGroups: vi.fn<AddonService['listGroups']>(),
    getGroup: vi.fn<AddonService['getGroup']>(),
    createGroup: vi.fn<AddonService['createGroup']>(),
    updateGroup: vi.fn<AddonService['updateGroup']>(),
  };

  beforeEach(() => {
    Object.values(service).forEach((method) => method.mockReset());
    service.listAddons.mockResolvedValue(ok([booth]));
    service.getAddon.mockResolvedValue(ok(booth));
    service.listGroups.mockResolvedValue(ok([dessert]));
    service.getGroup.mockResolvedValue(ok(dessert));
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/addons', component: AddonDirectoryComponent },
          { path: 'admin/addons/new', component: AddonEditComponent },
          { path: 'admin/addons/:addonId', component: AddonEditComponent },
          { path: 'admin/addons/groups/new', component: AddonGroupEditComponent },
          { path: 'admin/addons/groups/:groupId', component: AddonGroupEditComponent },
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
      groupId: null,
      displayOrder: 0,
    });
    expect(TestBed.inject(Router).url).toBe('/admin/addons');
    expect(page.view().querySelector('[role="status"]')?.textContent).toContain('Printed QR code');
  });

  it('takes an add-on off sale and keeps its other values', async () => {
    service.updateAddon.mockResolvedValue(ok(undefined));
    const page = await open('/admin/addons/a1');
    await page.click('[name="isActive"]');
    await page.click('[type="submit"]');
    expect(service.updateAddon).toHaveBeenCalledExactlyOnceWith('a1', {
      name: 'Ice cream booth',
      description: 'At your venue',
      unitPriceSen: 45000,
      maxQuantity: 1,
      status: 'inactive',
      groupId: null,
      displayOrder: 0,
    });
  });

  it('lists services with their options in order, also a service without options', async () => {
    const empty = { ...dessert, id: 'g2', name: 'Photo booth', displayOrder: 2 };
    service.listGroups.mockResolvedValue(ok([dessert, empty]));
    service.listAddons.mockResolvedValue(ok([booth, small, large]));
    const page = await open('/admin/addons');
    const names = [...page.view().querySelectorAll('tbody b')].map((item) => item.textContent);
    expect(names).toEqual([
      'Dessert table',
      '50 servings',
      '200 servings',
      'Photo booth',
      'Ice cream booth',
    ]);
    expect(page.text()).toContain('No options yet');
    expect(page.view().querySelector('a[href="/admin/addons/groups/g1"]')).not.toBeNull();
  });

  it('turns an add-on into an option of a service, with a maximum of 1', async () => {
    service.getAddon.mockResolvedValue(ok({ ...booth, maxQuantity: 5 }));
    service.updateAddon.mockResolvedValue(ok(undefined));
    const page = await open('/admin/addons/a1');
    const choice = page.view().querySelector<HTMLSelectElement>('[name="groupId"]')!;
    expect(choice.options[0].textContent).toContain('None, sold on its own');
    choice.selectedIndex = 1;
    choice.dispatchEvent(new Event('change'));
    await page.fill('displayOrder', '4');
    expect(page.view().querySelector('[name="maxQuantity"]')).toBeNull();
    await page.click('[type="submit"]');
    expect(service.updateAddon).toHaveBeenCalledExactlyOnceWith(
      'a1',
      expect.objectContaining({ groupId: 'g1', maxQuantity: 1, displayOrder: 4 }),
    );
  });

  it('selects the current service of an option', async () => {
    service.getAddon.mockResolvedValue(ok(large));
    const page = await open('/admin/addons/a2');
    const choice = page.view().querySelector<HTMLSelectElement>('[name="groupId"]')!;
    expect(choice.selectedOptions[0].textContent).toContain('Dessert table');
  });

  it('creates a service after explaining problems', async () => {
    service.createGroup.mockResolvedValue(ok(undefined));
    const page = await open('/admin/addons/groups/new');
    await page.click('[type="submit"]');
    expect(page.text()).toContain('Enter a name.');
    expect(service.createGroup).not.toHaveBeenCalled();
    await page.fill('name', ' Dessert table ');
    await page.fill('displayOrder', '2');
    await page.click('[type="submit"]');
    expect(service.createGroup).toHaveBeenCalledExactlyOnceWith({
      name: 'Dessert table',
      description: '',
      displayOrder: 2,
    });
    expect(TestBed.inject(Router).url).toBe('/admin/addons');
    expect(page.view().querySelector('[role="status"]')?.textContent).toContain('Dessert table');
  });

  it('edits a service and explains a repeated name', async () => {
    service.updateGroup.mockResolvedValue({ ok: false, error: 'name-exists' });
    const page = await open('/admin/addons/groups/g1');
    await page.fill('description', 'New text');
    await page.click('[type="submit"]');
    expect(service.updateGroup).toHaveBeenCalledExactlyOnceWith('g1', {
      name: 'Dessert table',
      description: 'New text',
      displayOrder: 1,
    });
    expect(page.text()).toContain('already uses this name');
  });

  it('reports a service that does not exist', async () => {
    service.getGroup.mockResolvedValue({ ok: false, error: 'not-found' });
    const page = await open('/admin/addons/groups/missing');
    expect(page.view().querySelector('[role="alert"]')?.textContent).toContain('not be found');
    expect(page.view().querySelector('form')).toBeNull();
  });

  it('keeps the form and explains a repeated name', async () => {
    service.updateAddon.mockResolvedValue({ ok: false, error: 'name-exists' });
    const page = await open('/admin/addons/a1');
    await page.click('[type="submit"]');
    expect(page.text()).toContain('already uses this name');
    expect(page.view().querySelector<HTMLInputElement>('[name="price"]')?.value).toBe('450');
  });
});
