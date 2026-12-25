import type { AddonErrorKind } from './addon.service';

export const ADDON_ERROR_MESSAGES: Record<AddonErrorKind, string> = {
  'invalid-input': 'The add-on was not accepted. Check the values and try again.',
  'name-exists': 'Another add-on already uses this name. Choose a different name.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found': 'This add-on could not be found. Check the link or return to the add-on list.',
  unavailable: 'Add-ons are unavailable right now. Try again shortly.',
};
