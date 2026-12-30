import { inject } from '@angular/core';
import { type CanMatchFn, type Route, Routes } from '@angular/router';
import type { CodePurpose } from './core/auth/account-code.service';
import { PORTAL_PATH_BY_ROLE, SESSION_CHECK_PATH } from './core/auth/portal-role';
import { DEMO_ACCESS } from './core/demo/demo-access';

/** The demo has no accounts and no Supabase connection. */
const hasAccounts: CanMatchFn = () => !inject(DEMO_ACCESS, { optional: true });

const codePage = (path: string, title: string, purpose: CodePurpose): Route => ({
  path,
  title,
  data: { purpose },
  canMatch: [hasAccounts],
  loadComponent: () =>
    import('./features/auth/account-code.component').then((m) => m.AccountCodeComponent),
});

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
  codePage('login/code', 'Vowed | Log in with a code', 'login'),
  codePage('register', 'Vowed | Create an account', 'register'),
  codePage('reset-password', 'Vowed | Reset password', 'recover'),
  {
    path: 'activate-account',
    title: 'Vowed | Activate account',
    loadComponent: () =>
      import('./features/auth/activate-account.component').then((m) => m.ActivateAccountComponent),
  },
  {
    path: SESSION_CHECK_PATH,
    title: 'Vowed | Connection problem',
    loadComponent: () =>
      import('./features/auth/session-check.component').then((m) => m.SessionCheckComponent),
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
