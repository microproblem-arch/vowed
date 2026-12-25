import { Routes } from '@angular/router';
import { PORTAL_PATH_BY_ROLE } from './core/auth/portal-role';

export const routes: Routes = [
  {
    path: 'e/:eventSlug',
    loadChildren: () => import('./features/guest/guest.routes').then((m) => m.GUEST_ROUTES),
  },
  {
    matcher: ([first]) =>
      ['event-unavailable', 'connection-problem'].includes(first?.path) ? { consumed: [] } : null,
    loadChildren: () => import('./features/guest/guest.routes').then((m) => m.GUEST_STATUS_ROUTES),
  },
  {
    path: 'login',
    title: 'Vowed | Log in',
    loadComponent: () => import('./features/auth/login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'activate-account',
    title: 'Vowed | Activate account',
    loadComponent: () =>
      import('./features/auth/activate-account.component').then((m) => m.ActivateAccountComponent),
  },
  {
    path: PORTAL_PATH_BY_ROLE.ADMIN,
    loadChildren: () => import('./features/portal/portal.routes').then((m) => m.adminRoutes),
  },
  {
    path: PORTAL_PATH_BY_ROLE.COUPLE,
    loadChildren: () => import('./features/portal/portal.routes').then((m) => m.coupleRoutes),
  },
  {
    path: '',
    loadComponent: () =>
      import('./features/public/public-layout.component').then((m) => m.PublicLayoutComponent),
    children: [
      {
        path: '',
        pathMatch: 'full',
        title: 'Vowed | Wedding memories',
        loadComponent: () =>
          import('./features/public/home.component').then((m) => m.HomeComponent),
      },
      {
        path: '**',
        title: 'Vowed | Page not found',
        loadComponent: () =>
          import('./features/public/not-found.component').then((m) => m.NotFoundComponent),
      },
    ],
  },
];
