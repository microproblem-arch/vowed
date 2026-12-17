import { Routes } from '@angular/router';
import { GuestShell } from './guest-shell';

/**
 * Mount under the event's public link, e.g. in app.routes.ts:
 *   { path: 'e/:eventSlug', loadChildren: () => import('./features/guest/guest.routes').then(m => m.GUEST_ROUTES) }
 * TODO: add a resolver that loads the event by slug/QR token into GuestSession, and a guard that
 * sends guests without a name to "name".
 */
export const GUEST_ROUTES: Routes = [
  {
    path: '',
    component: GuestShell,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'invitation' },
      { path: 'invitation', title: 'Wedding invitation', loadComponent: () => import('./guest-pages').then((m) => m.GuestInvitationPage) },
      { path: 'name', title: 'Your name', loadComponent: () => import('./guest-pages').then((m) => m.GuestNamePage) },
      { path: 'home', title: 'Guest home', loadComponent: () => import('./guest-pages').then((m) => m.GuestHomePage) },
      { path: 'gallery', title: 'Choose photos', loadComponent: () => import('./guest-pages').then((m) => m.GuestGalleryPage) },
      { path: 'upload', title: 'Uploading', loadComponent: () => import('./guest-pages').then((m) => m.GuestUploadPage) },
      { path: 'album', title: 'My album', loadComponent: () => import('./guest-pages').then((m) => m.GuestAlbumPage) },
      { path: 'wish', title: 'Write a wish', loadComponent: () => import('./guest-pages').then((m) => m.GuestWishPage) },
      { path: 'thanks', title: 'Terima kasih', loadComponent: () => import('./guest-pages').then((m) => m.GuestThanksPage) },
      { path: 'limit-reached', title: 'Photo limit reached', data: { kind: 'limit' }, loadComponent: () => import('./guest-pages').then((m) => m.GuestBlockedPage) },
      { path: 'uploads-closed', title: 'Uploads closed', data: { kind: 'closed' }, loadComponent: () => import('./guest-pages').then((m) => m.GuestBlockedPage) },
    ],
  },
  // Camera is full-screen, outside the shell's backdrop.
  { path: 'camera', title: 'Camera', loadComponent: () => import('./camera/camera-page').then((m) => m.CameraPage) },
];
