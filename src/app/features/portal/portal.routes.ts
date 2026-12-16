import { Routes } from '@angular/router';
import { portalAccessGuard } from '../../core/auth/portal-access.guard';
import { PortalLayoutComponent } from './portal-layout.component';
import { PortalPageComponent } from './portal-page.component';

export const adminRoutes: Routes = [
  {
    path: '',
    title: 'Admin portal',
    component: PortalLayoutComponent,
    canActivateChild: [portalAccessGuard],
    data: { requiredRole: 'ADMIN' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard',
        component: PortalPageComponent,
        data: { description: 'The admin overview will appear here when reporting is available.' },
      },
      // Customer pages stay direct children of the layout because portalAccessGuard reads
      // the required role from the activated route's parent.
      {
        path: 'customers',
        title: 'Customers',
        loadComponent: () =>
          import('../customers/customer-directory.component').then(
            (m) => m.CustomerDirectoryComponent,
          ),
      },
      {
        path: 'customers/:customerId',
        title: 'Customer details',
        loadComponent: () =>
          import('../customers/customer-detail.component').then((m) => m.CustomerDetailComponent),
      },
      {
        path: 'events',
        title: 'Events',
        component: PortalPageComponent,
        data: { description: 'Event management will sit in this workspace.' },
      },
      {
        path: 'storage',
        title: 'Storage usage',
        component: PortalPageComponent,
        data: { description: 'Storage reporting will appear here when connected.' },
      },
      {
        path: 'settings',
        title: 'Settings',
        component: PortalPageComponent,
        data: { description: 'Admin settings will appear here as they become available.' },
      },
    ],
  },
];

export const coupleRoutes: Routes = [
  {
    path: '',
    title: 'Couple portal',
    component: PortalLayoutComponent,
    canActivateChild: [portalAccessGuard],
    data: { requiredRole: 'COUPLE' },
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard',
        component: PortalPageComponent,
        data: {
          description: 'Your wedding overview will appear here once event access is available.',
        },
      },
      {
        path: 'event',
        title: 'Event details',
        component: PortalPageComponent,
        data: { description: 'Your wedding details will appear here when connected.' },
      },
      {
        path: 'album',
        title: 'Guest album',
        component: PortalPageComponent,
        data: {
          description: 'Your guests’ photos will appear here when album storage is available.',
        },
      },
      {
        path: 'wishes',
        title: 'Guest wishes',
        component: PortalPageComponent,
        data: { description: 'Your guests’ written wishes will appear here when connected.' },
      },
      {
        path: 'downloads',
        title: 'Downloads',
        component: PortalPageComponent,
        data: { description: 'Wedding downloads will appear here when exports are available.' },
      },
    ],
  },
];
