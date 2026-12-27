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

export function formatPrintedInvitations(count: number): string {
  if (count === 0) {
    return 'No printed invitations';
  }
  return `${count.toLocaleString()} printed ${count === 1 ? 'invitation' : 'invitations'}`;
}

/** The limit for all photos of an event together. */
export function formatStorage(storageGb: number): string {
  return `${storageGb.toLocaleString()} GB of photo storage`;
}

export const PACKAGE_ERROR_MESSAGES: Record<PackageErrorKind, string> = {
  'invalid-input': 'The package was not accepted. Check the values and try again.',
  'name-exists': 'Another package already uses this name. Choose a different name.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found': 'This package could not be found. Check the link or return to the package list.',
  unavailable: 'Packages are unavailable right now. Try again shortly.',
};
