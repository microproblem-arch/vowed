import { Routes } from '@angular/router';
import { CoupleLayout } from './couple-layout';

/**
 * Mount behind your couple auth guard, e.g.:
 *   { path: 'couple', canActivate: [coupleGuard], loadChildren: () => import('./features/couple/couple.routes').then(m => m.COUPLE_ROUTES) }
 * Dashboard, invitation editor, album, wishes etc. already exist in the design (see design/screens/couple)
 * and can be added as children of the same layout.
 */
export const COUPLE_ROUTES: Routes = [
  {
    path: '',
    component: CoupleLayout,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'package' },
      { path: 'booking-request', title: 'New booking request', loadComponent: () => import('./couple-pages').then((m) => m.CoupleBookingRequestPage) },
      { path: 'package', title: 'Your package', loadComponent: () => import('./couple-pages').then((m) => m.CouplePackagePage) },
      { path: 'uploads', title: 'Guest uploads', loadComponent: () => import('./couple-pages').then((m) => m.CoupleUploadsPage) },
    ],
  },
];
