import { TestBed } from '@angular/core/testing';
import { createClient } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { PackageService, type PackageValues } from './package.service';

const values: PackageValues = {
  name: 'Signature',
  description: 'For a full majlis',
  recommendedFor: 'Up to 500 guests',
  priceSen: 7900,
  uploadDays: 7,
  retentionDays: 30,
  features: ['camera', 'gallery_upload'],
  themes: ['ivory'],
  photoFilters: ['original'],
  storageGb: 30,
  printedInvitations: 20,
  status: 'active',
};

const columns = {
  name: 'Signature',
  description: 'For a full majlis',
  recommended_for: 'Up to 500 guests',
  price_sen: 7900,
  upload_days: 7,
  retention_days: 30,
  features: ['camera', 'gallery_upload'],
  themes: ['ivory'],
  photo_filters: ['original'],
  storage_allocation_gb: 30,
  printed_invitations: 20,
  status: 'active',
};

describe('PackageService', () => {
  const fetch = vi.fn<typeof globalThis.fetch>();
  let service: PackageService;

  beforeEach(() => {
    fetch.mockReset();
    // The real client with a fake network, so the tests cover the requests PostgREST receives.
    const client = createClient('http://supabase.test', 'test-key', {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch },
    });
    TestBed.configureTestingModule({ providers: [{ provide: SUPABASE_CLIENT, useValue: client }] });
    service = TestBed.inject(PackageService);
  });

  function respond(status: number, body: unknown): void {
    fetch.mockResolvedValue(new Response(body === null ? null : JSON.stringify(body), { status }));
  }

  function request() {
    const [url, init] = fetch.mock.calls[0];
    return {
      method: init?.method,
      query: new URL(String(url)).searchParams,
      body: init?.body ? JSON.parse(String(init.body)) : undefined,
    };
  }

  it('lists packages in display order', async () => {
    respond(200, [{ id: 'p1', ...columns }]);

    expect(await service.listPackages()).toEqual({ ok: true, value: [{ id: 'p1', ...values }] });
    expect(request().query.get('order')).toBe('display_order.asc,name.asc');
  });

  it('creates a package from the form values', async () => {
    respond(201, null);

    expect(await service.createPackage(values)).toEqual({ ok: true, value: undefined });
    expect(request()).toMatchObject({ method: 'POST', body: columns });
  });

  it('changes only its own columns, so a promotion or badge is kept', async () => {
    respond(200, [{ id: 'p1' }]);

    expect(await service.updatePackage('p1', values)).toEqual({ ok: true, value: undefined });
    expect(request().method).toBe('PATCH');
    expect(request().query.get('id')).toBe('eq.p1');
    expect(request().body).toEqual(columns);
  });

  it('reports a package that is missing or hidden by the row policy', async () => {
    respond(200, []);
    expect(await service.updatePackage('p1', values)).toEqual({ ok: false, error: 'not-found' });
    respond(200, []);
    expect(await service.getPackage('p1')).toEqual({ ok: false, error: 'not-found' });
  });

  it('treats a malformed ID in the link as a missing package', async () => {
    respond(400, { code: '22P02' });
    expect(await service.getPackage('nonsense')).toEqual({ ok: false, error: 'not-found' });
  });

  it.each([
    [409, '23505', 'name-exists'],
    [400, '23514', 'invalid-input'],
    [401, 'PGRST303', 'signed-out'],
    [403, '42501', 'forbidden'],
    [500, 'XX000', 'unavailable'],
  ] as const)('maps an HTTP %s with code %s to %s', async (status, code, error) => {
    respond(status, { code, message: 'fixture' });
    expect(await service.createPackage(values)).toEqual({ ok: false, error });
  });
});
