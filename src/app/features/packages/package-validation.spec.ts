import { type PackageDraft, packageProblems, toPackageValues } from './package-validation';

const draft: PackageDraft = {
  name: 'Signature',
  description: 'For a full majlis',
  recommendedFor: 'Up to 500 guests',
  priceRm: 79,
  uploadDays: 7,
  retentionDays: 30,
  storageGb: 30,
  printedInvitations: 20,
  features: ['camera'],
  themes: ['ivory'],
  photoFilters: ['original'],
  status: 'hidden',
};

describe('packageProblems', () => {
  it.each<Partial<PackageDraft>>([
    {},
    { priceRm: 0 },
    { priceRm: 19.99 },
    { priceRm: 1234.56 },
    { uploadDays: 0, retentionDays: 1 },
    { printedInvitations: 0 },
    { features: [] },
    { features: ['gallery_upload', 'video'] },
    { name: '💍'.repeat(60) },
  ])('accepts %j', (changes) => {
    expect(packageProblems({ ...draft, ...changes })).toEqual({});
  });

  it.each<[Partial<PackageDraft>, keyof PackageDraft]>([
    [{ name: '  ' }, 'name'],
    [{ name: 'a'.repeat(61) }, 'name'],
    [{ description: 'a'.repeat(301) }, 'description'],
    [{ recommendedFor: 'a'.repeat(121) }, 'recommendedFor'],
    [{ priceRm: null }, 'priceRm'],
    [{ priceRm: -1 }, 'priceRm'],
    [{ priceRm: 19.999 }, 'priceRm'],
    [{ uploadDays: null }, 'uploadDays'],
    [{ uploadDays: 1.5 }, 'uploadDays'],
    [{ retentionDays: 7 }, 'retentionDays'],
    [{ storageGb: 0 }, 'storageGb'],
    [{ printedInvitations: null }, 'printedInvitations'],
    [{ printedInvitations: -1 }, 'printedInvitations'],
    [{ printedInvitations: 1.5 }, 'printedInvitations'],
    [{ features: ['wishes', 'video'] }, 'features'],
    [{ themes: [] }, 'themes'],
  ])('rejects %j', (changes, field) => {
    expect(Object.keys(packageProblems({ ...draft, ...changes }))).toEqual([field]);
  });
});

it('converts the price to exact sen and trims text', () => {
  // 19.99 * 100 is 1998.9999999999998 in floating point.
  const values = toPackageValues({ ...draft, name: ' Signature ', priceRm: 19.99 });
  expect(values).toMatchObject({ name: 'Signature', priceSen: 1999 });
  expect(values).not.toHaveProperty('priceRm');
});
