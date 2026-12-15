import { inject } from '@angular/core';
import { CanActivateChildFn, Router, UrlTree } from '@angular/router';
import { AuthService, type ReadyAuthState } from './auth.service';
import type { PortalRole } from './portal-role';

export const portalAccessGuard: CanActivateChildFn = async (route) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  return portalAccessDestination(
    router,
    await auth.whenReady(),
    route.parent?.data['requiredRole'],
  );
};

export function portalAccessDestination(
  router: Router,
  state: ReadyAuthState,
  requiredRole: PortalRole | undefined,
): true | UrlTree {
  if (state.status === 'authorized' && state.profile.role === requiredRole) {
    return true;
  }
  if (state.status === 'signed-out') {
    return router.createUrlTree(['/login']);
  }
  return router.createUrlTree(['/login'], {
    queryParams: { access: state.status === 'unavailable' ? 'unavailable' : 'denied' },
  });
}
