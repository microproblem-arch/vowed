import { Routes } from '@angular/router';
import { AdminLayout } from './admin-layout';

/**
 * Mount behind your admin role guard (role is enforced again in Postgres via RLS), e.g.:
 *   { path: 'admin', canActivate: [adminGuard], loadChildren: () => import('./features/admin/admin.routes').then(m => m.ADMIN_ROUTES) }
 */
const pages = () => import('./admin-pages');

export const ADMIN_ROUTES: Routes = [
  {
    path: '',
    component: AdminLayout,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'packages' },
      { path: 'packages', title: 'Packages', loadComponent: () => pages().then((m) => m.AdminPackagesPage) },
      { path: 'packages/:packageId', title: 'Edit package', loadComponent: () => pages().then((m) => m.AdminPackageEditPage) },
      { path: 'customers/:customerId', title: 'Event bookings', loadComponent: () => pages().then((m) => m.AdminCustomerBookingsPage) },
      { path: 'customers/:customerId/new-booking', title: 'New event booking', loadComponent: () => pages().then((m) => m.AdminNewBookingPage) },
      { path: 'storage', title: 'Storage monitoring', loadComponent: () => pages().then((m) => m.AdminStoragePage) },
      { path: 'storage/:bookingId', title: 'Event storage', loadComponent: () => pages().then((m) => m.AdminEventStoragePage) },
    ],
  },
];
