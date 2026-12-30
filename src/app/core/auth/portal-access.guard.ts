import { inject } from '@angular/core';
import { CanActivateChildFn, RedirectCommand, Router, UrlTree } from '@angular/router';
import { AuthService, type ReadyAuthState } from './auth.service';
import { SESSION_CHECK_PATH, type PortalRole } from './portal-role';

export const portalAccessGuard: CanActivateChildFn = async (route, { url }) => {
  const auth = inject(AuthService);
  const router = inject(Router);
  const state = await auth.whenReady();
  if (state.status === 'unavailable') {
    // The address stays the requested one, so reloading the page also tries again.
    return new RedirectCommand(router.createUrlTree(['/', SESSION_CHECK_PATH]), {
      skipLocationChange: true,
      info: { requestedUrl: url },
    });
  }
  return portalAccessDestination(router, state, route.parent?.data['requiredRole']);
};

export function portalAccessDestination(
  router: Router,
  state: Exclude<ReadyAuthState, { status: 'unavailable' }>,
  requiredRole: PortalRole | undefined,
): true | UrlTree {
  if (state.status === 'authorized' && state.profile.role === requiredRole) {
    return true;
  }
  if (state.status === 'signed-out') {
    return router.createUrlTree(['/login']);
  }
  if (state.status === 'no-profile') {
    return router.createUrlTree(['/register']);
  }
  return router.createUrlTree(['/login'], { queryParams: { access: 'denied' } });
}
