import type { PackageErrorKind } from './package.service';

export const PACKAGE_ERROR_MESSAGES: Record<PackageErrorKind, string> = {
  'invalid-input': 'The package was not accepted. Check the values and try again.',
  'name-exists': 'Another package already uses this name. Choose a different name.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found': 'This package could not be found. Check the link or return to the package list.',
  unavailable: 'Packages are unavailable right now. Try again shortly.',
};
