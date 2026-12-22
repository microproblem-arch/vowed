import { Routes } from '@angular/router';
import { PORTAL_PATH_BY_ROLE } from './core/auth/portal-role';
import { HomeComponent } from './features/public/home.component';
import { NotFoundComponent } from './features/public/not-found.component';
import { PublicLayoutComponent } from './features/public/public-layout.component';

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
    // Outside the portal, so nobody mistakes the pretend bank for a part of Vowed.
    path: 'test-bank',
    loadChildren: () => import('./features/portal/portal.routes').then((m) => m.testBankRoutes),
  },
  {
    path: '',
    component: PublicLayoutComponent,
    children: [
      { path: '', pathMatch: 'full', component: HomeComponent, title: 'Vowed | Wedding memories' },
      { path: '**', component: NotFoundComponent, title: 'Vowed | Page not found' },
    ],
  },
];
