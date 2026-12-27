import type { AddonOption } from './addon.service';
import {
  type AddonDraft,
  addonGroupProblems,
  addonProblems,
  toAddonLines,
  toAddonValues,
} from './addon-validation';

const booth = { id: 'g1', name: 'Ice cream booth', description: '' };
const servings200: AddonOption = {
  id: 'a200',
  name: '200 servings',
  description: '',
  unitPriceSen: 45000,
  maxQuantity: 1,
  group: booth,
  lineName: 'Ice cream booth: 200 servings',
};
const draft: AddonDraft = {
  name: '200 servings',
  description: '',
  priceRm: 450,
  maxQuantity: 1,
  status: 'inactive',
  groupId: 'g1',
  displayOrder: 3,
};

it('names an option with its service, and says which service it belongs to', () => {
  expect(toAddonLines([servings200], { a200: 1 })).toEqual([
    {
      addonId: 'a200',
      groupId: 'g1',
      name: 'Ice cream booth: 200 servings',
      unitPriceSen: 45000,
      quantity: 1,
      totalSen: 45000,
    },
  ]);
});

describe('addonProblems', () => {
  it.each<Partial<AddonDraft>>([{}, { displayOrder: 0 }, { groupId: null, maxQuantity: 500 }])(
    'accepts %j',
    (changes) => {
      expect(addonProblems({ ...draft, ...changes })).toEqual({});
    },
  );

  it.each<[Partial<AddonDraft>, keyof AddonDraft]>([
    [{ maxQuantity: 2 }, 'maxQuantity'],
    [{ groupId: null, maxQuantity: 0 }, 'maxQuantity'],
    [{ displayOrder: null }, 'displayOrder'],
    [{ displayOrder: -1 }, 'displayOrder'],
    [{ name: ' ' }, 'name'],
  ])('rejects %j', (changes, field) => {
    expect(Object.keys(addonProblems({ ...draft, ...changes }))).toEqual([field]);
  });

  it('explains why an option cannot have a quantity', () => {
    expect(addonProblems({ ...draft, maxQuantity: 2 }).maxQuantity).toBe(
      'An option of a service has a maximum of 1.',
    );
  });
});

it('keeps the service and order in the values to save', () => {
  expect(toAddonValues({ ...draft, name: ' 200 servings ' })).toEqual({
    name: '200 servings',
    description: '',
    unitPriceSen: 45000,
    maxQuantity: 1,
    status: 'inactive',
    groupId: 'g1',
    displayOrder: 3,
  });
});

it('checks a service like the database does', () => {
  const service = { name: 'Ice cream booth', description: '', displayOrder: 0 };
  expect(addonGroupProblems(service)).toEqual({});
  expect(Object.keys(addonGroupProblems({ ...service, name: 'a'.repeat(61) }))).toEqual(['name']);
  expect(Object.keys(addonGroupProblems({ ...service, displayOrder: 1.5 }))).toEqual([
    'displayOrder',
  ]);
});
