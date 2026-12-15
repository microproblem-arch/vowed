import { Routes } from '@angular/router';
import { PortalLayoutComponent } from './portal-layout.component';
import { PortalPageComponent } from './portal-page.component';

export const portalRoutes: Routes = [
  {
    path: 'admin',
    title: 'Admin portal',
    component: PortalLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', redirectTo: 'dashboard' },
      {
        path: 'dashboard',
        title: 'Dashboard',
        component: PortalPageComponent,
        data: { description: 'The admin overview will appear here when reporting is available.' },
      },
      {
        path: 'customers',
        title: 'Customers',
        component: PortalPageComponent,
        data: { description: 'Customer management will sit in this workspace.' },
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
  {
    path: 'couple',
    title: 'Couple portal',
    component: PortalLayoutComponent,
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
