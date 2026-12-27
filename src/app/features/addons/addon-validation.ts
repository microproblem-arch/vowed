import {
  isLongerThan,
  isWholeNumberFrom,
  priceProblem,
  toSen,
} from '../packages/package-validation';
import type { AddonGroupValues, AddonOption, AddonValues } from './addon.service';

/** The form's values. A cleared number field is null, and the price is in ringgit. */
export type AddonDraft = Omit<AddonValues, 'unitPriceSen' | 'maxQuantity' | 'displayOrder'> & {
  priceRm: number | null;
  maxQuantity: number | null;
  displayOrder: number | null;
};

export type AddonGroupDraft = Omit<AddonGroupValues, 'displayOrder'> & {
  displayOrder: number | null;
};

export type AddonProblems = Partial<Record<keyof AddonDraft, string>>;
export type AddonGroupProblems = Partial<Record<keyof AddonGroupDraft, string>>;

const NAME_MAX_LENGTH = 60;
const DESCRIPTION_MAX_LENGTH = 300;

/** Mirrors the constraints of `cfg_addon_group`, so Admins see problems before saving. */
export function addonGroupProblems(draft: AddonGroupDraft): AddonGroupProblems {
  const problems: AddonGroupProblems = {};
  if (!draft.name.trim()) {
    problems.name = 'Enter a name.';
  } else if (isLongerThan(draft.name, NAME_MAX_LENGTH)) {
    problems.name = `Use ${NAME_MAX_LENGTH} characters or fewer.`;
  }
  if (isLongerThan(draft.description, DESCRIPTION_MAX_LENGTH)) {
    problems.description = `Use ${DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  }
  if (!isWholeNumberFrom(0, draft.displayOrder)) {
    problems.displayOrder = 'Enter a whole number, 0 or more.';
  }
  return problems;
}

/** Mirrors the constraints of `cfg_addon`. It has the same name, description and order as a service. */
export function addonProblems(draft: AddonDraft): AddonProblems {
  const problems: AddonProblems = addonGroupProblems(draft);
  const price = priceProblem(draft.priceRm);
  if (price) {
    problems.priceRm = price;
  }
  if (!isWholeNumberFrom(1, draft.maxQuantity)) {
    problems.maxQuantity = 'Enter a whole number, 1 or more.';
  } else if (draft.groupId && draft.maxQuantity !== 1) {
    problems.maxQuantity = 'An option of a service has a maximum of 1.';
  }
  return problems;
}

/** Call only with a draft that has no problems. */
export function toAddonValues(draft: AddonDraft): AddonValues {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    unitPriceSen: toSen(draft.priceRm!),
    maxQuantity: draft.maxQuantity!,
    status: draft.status,
    groupId: draft.groupId,
    displayOrder: draft.displayOrder!,
  };
}

/** Call only with a draft that has no problems. */
export function toAddonGroupValues(draft: AddonGroupDraft): AddonGroupValues {
  return {
    name: draft.name.trim(),
    description: draft.description.trim(),
    displayOrder: draft.displayOrder!,
  };
}

/** Quantities by add-on ID. Missing, null and 0 mean that the add-on is not chosen. */
export type AddonQuantities = Readonly<Record<string, number | null>>;

/** One add-on of a booking, with its price. */
export interface AddonLine {
  addonId: string;
  /** The service that it was an option of when it was chosen. */
  groupId: string | null;
  name: string;
  unitPriceSen: number;
  quantity: number;
  totalSen: number;
}

export function quantityProblem(
  { maxQuantity }: AddonOption,
  quantity: number | null | undefined,
): string {
  const isValid = !quantity || (isWholeNumberFrom(1, quantity) && quantity <= maxQuantity);
  return isValid ? '' : `Enter a whole number from 0 to ${maxQuantity}.`;
}

/** The chosen add-ons. A quantity with a problem is left out. */
export function toAddonLines(
  options: readonly AddonOption[],
  quantities: AddonQuantities,
): AddonLine[] {
  return options.flatMap((option) => {
    const quantity = quantities[option.id];
    if (!quantity || quantityProblem(option, quantity)) {
      return [];
    }
    const { id: addonId, group, lineName: name, unitPriceSen } = option;
    const totalSen = unitPriceSen * quantity;
    return [{ addonId, groupId: group?.id ?? null, name, unitPriceSen, quantity, totalSen }];
  });
}
