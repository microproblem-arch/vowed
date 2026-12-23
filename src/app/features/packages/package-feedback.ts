import type { PackageErrorKind, PackageFeature } from './package.service';

export const FEATURE_LABELS: Record<PackageFeature, string> = {
  invitation: 'Digital invitation',
  qr: 'QR code',
  camera: 'Guest camera',
  gallery_upload: 'Gallery upload',
  video: 'Short videos',
  wishes: 'Guest wishes',
  guest_album: 'Personal guest album',
  download: 'Album download',
};

export const PACKAGE_ERROR_MESSAGES: Record<PackageErrorKind, string> = {
  'invalid-input': 'The package was not accepted. Check the values and try again.',
  'name-exists': 'Another package already uses this name. Choose a different name.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found': 'This package could not be found. Check the link or return to the package list.',
  unavailable: 'Packages are unavailable right now. Try again shortly.',
};
