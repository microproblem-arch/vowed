import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { eventStatusRedirect } from './guest-event-status';
import { GuestSessionService } from './guest-session.service';

/** Opens the event named by the link, and restores the guest who joined it in this browser. */
export const guestEventGuard: CanActivateFn = async (route) => {
  const router = inject(Router);
  const result = await inject(GuestSessionService).open(route.paramMap.get('eventSlug') ?? '');
  if (result.ok) {
    return true;
  }
  const status =
    result.problem === 'event-unavailable' ? 'event-unavailable' : 'connection-problem';
  return eventStatusRedirect(router, status);
};

/** Sends a guest who hasn't joined the event to the name page first. */
export const guestNameGuard = () => {
  const session = inject(GuestSessionService);
  return session.guestName() ? true : inject(Router).createUrlTree(session.path('name'));
};
