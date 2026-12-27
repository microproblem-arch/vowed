import type { PackageValues } from './package.service';

/** The form's values. A cleared number field is null, and the price is in ringgit. */
export type PackageDraft = Omit<
  PackageValues,
  'priceSen' | 'uploadDays' | 'retentionDays' | 'storageGb' | 'printedInvitations'
> & {
  priceRm: number | null;
  uploadDays: number | null;
  retentionDays: number | null;
  storageGb: number | null;
  printedInvitations: number | null;
};

export type PackageProblems = Partial<Record<keyof PackageDraft, string>>;

const NAME_MAX_LENGTH = 60;
const DESCRIPTION_MAX_LENGTH = 300;
const RECOMMENDED_FOR_MAX_LENGTH = 120;

/**
 * Mirrors the constraints of `cfg_package`, so Admins see problems before saving. PostgreSQL still
 * enforces them.
 */
export function packageProblems(draft: PackageDraft): PackageProblems {
  const problems: PackageProblems = {};

  if (!draft.name.trim()) {
    problems.name = 'Enter a package name.';
  } else if (isLongerThan(draft.name, NAME_MAX_LENGTH)) {
    problems.name = `Use ${NAME_MAX_LENGTH} characters or fewer.`;
  }
  if (isLongerThan(draft.description, DESCRIPTION_MAX_LENGTH)) {
    problems.description = `Use ${DESCRIPTION_MAX_LENGTH} characters or fewer.`;
  }
  if (isLongerThan(draft.recommendedFor, RECOMMENDED_FOR_MAX_LENGTH)) {
    problems.recommendedFor = `Use ${RECOMMENDED_FOR_MAX_LENGTH} characters or fewer.`;
  }

  const price = priceProblem(draft.priceRm);
  if (price) {
    problems.priceRm = price;
  }
  if (!isWholeNumberFrom(0, draft.uploadDays)) {
    problems.uploadDays = 'Enter a whole number of days, 0 or more.';
  }
  if (!isWholeNumberFrom(1, draft.retentionDays)) {
    problems.retentionDays = 'Enter a whole number of days, 1 or more.';
  } else if (draft.uploadDays !== null && draft.retentionDays! <= draft.uploadDays) {
    problems.retentionDays = 'Keep the album for longer than the upload period.';
  }
  if (!isWholeNumberFrom(1, draft.storageGb)) {
    problems.storageGb = 'Enter a whole number of GB, 1 or more.';
  }
  if (!isWholeNumberFrom(0, draft.printedInvitations)) {
    problems.printedInvitations = 'Enter a whole number, 0 or more.';
  }

  const hasVideoSource =
    draft.features.includes('camera') || draft.features.includes('gallery_upload');
  if (draft.features.includes('video') && !hasVideoSource) {
    problems.features = 'Short videos also need the guest camera or gallery upload.';
  }
  if (draft.themes.length === 0) {
    problems.themes = 'Choose at least one theme.';
  }
  return problems;
}

/** Call only with a draft that has no problems. */
export function toPackageValues(draft: PackageDraft): PackageValues {
  const { priceRm, uploadDays, retentionDays, storageGb, printedInvitations, ...rest } = draft;
  return {
    ...rest,
    name: draft.name.trim(),
    description: draft.description.trim(),
    recommendedFor: draft.recommendedFor.trim(),
    priceSen: toSen(priceRm!),
    uploadDays: uploadDays!,
    retentionDays: retentionDays!,
    storageGb: storageGb!,
    printedInvitations: printedInvitations!,
  };
}

/** Rounds because decimals such as 19.99 × 100 are not exact in floating point. */
export function toSen(priceRm: number): number {
  return Math.round(priceRm * 100);
}

export function priceProblem(priceRm: number | null): string {
  if (priceRm === null || priceRm < 0) {
    return 'Enter a price of RM 0 or more.';
  }
  return priceRm === toSen(priceRm) / 100 ? '' : 'Use at most two decimal places.';
}

export function isLongerThan(text: string, maxLength: number): boolean {
  // PostgreSQL counts characters, not UTF-16 code units.
  return Array.from(text.trim()).length > maxLength;
}

export function isWholeNumberFrom(minimum: number, value: number | null): boolean {
  return Number.isInteger(value) && value! >= minimum;
}
