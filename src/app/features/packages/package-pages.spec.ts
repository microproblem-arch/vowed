import { TestBed } from '@angular/core/testing';
import { provideRouter, Router } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { PackageDirectoryComponent } from './package-directory.component';
import { PackageEditComponent } from './package-edit.component';
import { PackageService, type Package, type PackageResult } from './package.service';

const signature: Package = {
  id: 'p1',
  name: 'Signature',
  description: 'For a full majlis',
  recommendedFor: 'Up to 500 guests',
  priceSen: 7990,
  uploadDays: 7,
  retentionDays: 30,
  features: ['qr', 'camera', 'gallery_upload', 'download'],
  themes: ['ivory'],
  photoFilters: ['original', 'signature'],
  storageGb: 30,
  printedInvitations: 20,
  status: 'active',
};
const retired: Package = { ...signature, id: 'p2', name: 'Retired', status: 'inactive' };

describe('Admin package pages', () => {
  const service = {
    listPackages: vi.fn<() => Promise<PackageResult<Package[]>>>(),
    getPackage: vi.fn<(id: string) => Promise<PackageResult<Package>>>(),
    createPackage: vi.fn<PackageService['createPackage']>(),
    updatePackage: vi.fn<PackageService['updatePackage']>(),
  };

  beforeEach(() => {
    Object.values(service).forEach((method) => method.mockReset());
    service.listPackages.mockResolvedValue({ ok: true, value: [signature, retired] });
    service.getPackage.mockResolvedValue({ ok: true, value: signature });
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/packages', component: PackageDirectoryComponent },
          { path: 'admin/packages/new', component: PackageEditComponent },
          { path: 'admin/packages/:packageId', component: PackageEditComponent },
        ]),
        { provide: PackageService, useValue: service },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    const view = () => harness.routeNativeElement as HTMLElement;
    return {
      view,
      settle: () => harness.fixture.whenStable(),
      click: async (label: string) => {
        const controls = [...view().querySelectorAll<HTMLElement>('button, label')];
        controls.find((control) => control.textContent?.trim() === label)!.click();
        await harness.fixture.whenStable();
      },
      fill: (name: string, value: string) => {
        const field = view().querySelector<HTMLInputElement>(`[name="${name}"]`)!;
        field.value = value;
        field.dispatchEvent(new Event('input'));
      },
      submit: async () => {
        view().querySelector('form')!.dispatchEvent(new Event('submit'));
        await harness.fixture.whenStable();
      },
    };
  }

  it('lists real packages, including sen, and filters by status', async () => {
    const page = await open('/admin/packages');
    const rows = () => [...page.view().querySelectorAll('tbody tr')].map((row) => row.textContent);

    expect(rows()).toHaveLength(2);
    expect(rows()[0]).toContain('RM 79.90');
    expect(rows()[0]).toContain('30 GB');
    expect(rows()[0]).toContain('20 printed invitations');

    await page.click('Inactive');
    expect(rows()).toHaveLength(1);
    expect(rows()[0]).toContain('Retired');
  });

  it('shows a loading failure and retries', async () => {
    service.listPackages.mockResolvedValueOnce({ ok: false, error: 'unavailable' });
    const page = await open('/admin/packages');
    expect(page.view().querySelector('[role="alert"]')?.textContent).toContain('unavailable');

    await page.click('Try again');
    expect(page.view().querySelectorAll('tbody tr')).toHaveLength(2);
  });

  it('creates a hidden package and confirms it in the list', async () => {
    service.createPackage.mockResolvedValue({ ok: true, value: undefined });
    const page = await open('/admin/packages/new');
    page.fill('name', ' Essential ');
    page.fill('price', '49.9');
    page.fill('uploadDays', '3');
    page.fill('retentionDays', '14');
    page.fill('storage', '10');
    await page.click('Guest camera');
    await page.click('Ivory');
    await page.submit();

    expect(service.createPackage).toHaveBeenCalledExactlyOnceWith({
      name: 'Essential',
      description: '',
      recommendedFor: '',
      priceSen: 4990,
      uploadDays: 3,
      retentionDays: 14,
      storageGb: 10,
      printedInvitations: 0,
      features: ['qr', 'download', 'camera'],
      themes: ['ivory'],
      photoFilters: ['original'],
      status: 'hidden',
    });
    expect(TestBed.inject(Router).url).toBe('/admin/packages');
    expect(page.view().querySelector('[role="status"]')?.textContent).toContain('Essential');
  });

  it('sets the printed invitations, and says that customers see the storage limit', async () => {
    service.updatePackage.mockResolvedValue({ ok: true, value: undefined });
    const page = await open('/admin/packages/p1');
    expect(page.view().textContent).toContain('Customers see this limit');
    expect(page.view().textContent).not.toContain('Never shown to couples');
    page.fill('printedInvitations', '');
    await page.submit();
    expect(page.view().textContent).toContain('Enter a whole number, 0 or more.');
    expect(service.updatePackage).not.toHaveBeenCalled();

    page.fill('printedInvitations', '50');
    await page.submit();
    expect(service.updatePackage).toHaveBeenCalledExactlyOnceWith(
      'p1',
      expect.objectContaining({ printedInvitations: 50 }),
    );
  });

  it('does not offer videos, which are not built yet', async () => {
    const page = await open('/admin/packages/new');
    const features = page.view().querySelector('[aria-label="Features included"]');
    expect(features?.textContent).toContain('Guest camera');
    expect(features?.textContent).not.toContain('video');
  });

  it('explains problems instead of saving an incomplete package', async () => {
    const page = await open('/admin/packages/new');
    expect(page.view().querySelector('.problem')).toBeNull();
    await page.submit();

    expect(service.createPackage).not.toHaveBeenCalled();
    expect(page.view().querySelector('[name="name"]')?.getAttribute('aria-invalid')).toBe('true');
    expect(page.view().textContent).toContain('Choose at least one theme.');
  });

  it('deactivates a package and keeps its other values', async () => {
    service.updatePackage.mockResolvedValue({ ok: true, value: undefined });
    const page = await open('/admin/packages/p1');
    await page.click('Inactive');
    await page.submit();

    const { id, ...values } = signature;
    expect(service.updatePackage).toHaveBeenCalledExactlyOnceWith(id, {
      ...values,
      status: 'inactive',
    });
  });

  it('keeps the form and explains a repeated name', async () => {
    service.updatePackage.mockResolvedValue({ ok: false, error: 'name-exists' });
    const page = await open('/admin/packages/p1');
    page.fill('name', 'Retired');
    await page.submit();

    expect(page.view().querySelector('[role="alert"]')?.textContent).toContain('already uses');
    expect(page.view().querySelector<HTMLInputElement>('[name="name"]')?.value).toBe('Retired');
  });

  it('reports a package that does not exist', async () => {
    service.getPackage.mockResolvedValue({ ok: false, error: 'not-found' });
    const page = await open('/admin/packages/missing');

    expect(page.view().querySelector('[role="alert"]')?.textContent).toContain('not be found');
    expect(page.view().querySelector('form')).toBeNull();
  });
});
