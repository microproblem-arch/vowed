import { Routes } from '@angular/router';
import { GuestShellComponent } from './guest-shell.component';
import { guestEventGuard, guestNameGuard } from './guest.guards';
import { guestTitle } from './guest-text';

const pages = () => import('./pages/guest-pages');

/**
 * The guest journey, mounted at `e/:eventSlug`. The event link itself shows the invitation;
 * every page after the name step needs the guest's name.
 */
export const GUEST_ROUTES: Routes = [
  {
    path: '',
    canActivate: [guestEventGuard],
    children: [
      // The camera is full-screen, outside the shell and its backdrop.
      {
        path: 'camera',
        title: guestTitle('camera'),
        canActivate: [guestNameGuard],
        loadComponent: () =>
          import('./camera/camera-page.component').then((m) => m.CameraPageComponent),
      },
      {
        path: '',
        component: GuestShellComponent,
        children: [
          {
            path: '',
            pathMatch: 'full',
            title: guestTitle('invitation'),
            loadComponent: () => pages().then((m) => m.GuestInvitationComponent),
          },
          {
            path: 'name',
            title: guestTitle('name'),
            loadComponent: () => pages().then((m) => m.GuestNameComponent),
          },
          {
            path: '',
            canActivateChild: [guestNameGuard],
            children: [
              {
                path: 'home',
                title: guestTitle('home'),
                loadComponent: () => pages().then((m) => m.GuestHomeComponent),
              },
              {
                path: 'gallery',
                title: guestTitle('gallery'),
                loadComponent: () => pages().then((m) => m.GuestGalleryComponent),
              },
              {
                path: 'upload',
                title: guestTitle('upload'),
                loadComponent: () => pages().then((m) => m.GuestUploadComponent),
              },
              {
                path: 'album',
                title: guestTitle('album'),
                loadComponent: () => pages().then((m) => m.GuestAlbumComponent),
              },
              {
                path: 'wish',
                title: guestTitle('wish'),
                loadComponent: () => pages().then((m) => m.GuestWishComponent),
              },
              {
                path: 'thanks',
                title: guestTitle('thanks'),
                loadComponent: () => pages().then((m) => m.GuestThanksComponent),
              },
              {
                path: 'limit-reached',
                title: guestTitle('limitReached'),
                data: { reason: 'limit' },
                loadComponent: () => pages().then((m) => m.GuestBlockedComponent),
              },
              {
                path: 'uploads-closed',
                title: guestTitle('uploadsClosed'),
                data: { reason: 'closed' },
                loadComponent: () => pages().then((m) => m.GuestBlockedComponent),
              },
            ],
          },
        ],
      },
    ],
  },
];

/** Pages for an event link that cannot be opened. See guest-event-status.ts. */
export const GUEST_STATUS_ROUTES: Routes = [
  {
    path: '',
    component: GuestShellComponent,
    children: [
      {
        path: 'event-unavailable',
        title: guestTitle('eventUnavailable'),
        data: { status: 'event-unavailable' },
        loadComponent: () => pages().then((m) => m.GuestEventStatusComponent),
      },
      {
        path: 'connection-problem',
        title: guestTitle('connectionProblem'),
        data: { status: 'connection-problem' },
        loadComponent: () => pages().then((m) => m.GuestEventStatusComponent),
      },
    ],
  },
];
