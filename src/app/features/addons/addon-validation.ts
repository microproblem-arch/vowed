import {
  isLongerThan,
  isWholeNumberFrom,
  priceProblem,
  toSen,
} from '../packages/package-validation';
import type { AddonOption, AddonValues } from './addon.service';

/** The form's values. A cleared number field is null, and the price is in ringgit. */
export type AddonDraft = Omit<AddonValues, 'unitPriceSen' | 'maxQuantity'> & {
  priceRm: number | null;
  maxQuantity: number | null;
};

export type AddonProblems = Partial<Record<keyof AddonDraft, string>>;

const NAME_MAX_LENGTH = 60;
const DESCRIPTION_MAX_LENGTH = 300;

/** Mirrors the constraints of `cfg_addon`, so Admins see problems before saving. */
export function addonProblems(draft: AddonDraft): AddonProblems {
  const problems: AddonProblems = {};
  if (!draft.name.trim()) {
    problems.name = 'Enter a name.';
  } else if (isLongerThan(draft.name, NAME_MAX_LENGTH)) {
    problems.name = `Use ${NAME_MAX_LENGTH} characters or fewer.`;
  }
  if (isLongerThan(draft.description, DESCRIPTION_MAX_LENGTH)) {
    problems.description = `Use ${DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  }
  const price = priceProblem(draft.priceRm);
  if (price) {
    problems.priceRm = price;
  }
  if (!isWholeNumberFrom(1, draft.maxQuantity)) {
    problems.maxQuantity = 'Enter a whole number, 1 or more.';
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
  };
}

/** Quantities by add-on ID. Missing, null and 0 mean that the add-on is not chosen. */
export type AddonQuantities = Readonly<Record<string, number | null>>;

/** One add-on of a booking, with its price. */
export interface AddonLine {
  addonId: string;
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
    const { id: addonId, name, unitPriceSen } = option;
    return [{ addonId, name, unitPriceSen, quantity, totalSen: unitPriceSen * quantity }];
  });
}
