import type { AddonErrorKind } from './addon.service';

export const ADDON_ERROR_MESSAGES: Record<AddonErrorKind, string> = {
  'invalid-input': 'The values were not accepted. Check them and try again.',
  'name-exists': 'Another add-on or service already uses this name. Choose a different name.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found':
    'This add-on or service could not be found. Check the link or return to the add-on list.',
  unavailable: 'Add-ons are unavailable right now. Try again shortly.',
};
