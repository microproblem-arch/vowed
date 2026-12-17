import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { GuestSessionService } from './guest-session.service';

/** Opens the event named by the link. Unknown or unpublished events show the not-found page. */
export const guestEventGuard: CanActivateFn = (route) => {
  const event = inject(GuestSessionService).open(route.paramMap.get('eventSlug'));
  // Any unmatched URL renders the public not-found page.
  return event ? true : inject(Router).createUrlTree(['/not-found']);
};

/** Sends a guest who hasn't given their name to the name page first. */
export const guestNameGuard = () => {
  const session = inject(GuestSessionService);
  return session.guestName() ? true : inject(Router).createUrlTree(session.path('name'));
};
