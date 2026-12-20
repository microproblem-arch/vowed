import { inject } from '@angular/core';
import { RedirectCommand, Router } from '@angular/router';

/** Pages shown instead of an event that cannot be opened. */
export type EventStatus = 'event-unavailable' | 'connection-problem';

// The address bar keeps the event link, so reloading the page tries the event again. The router's
// `browserUrl` option would not do: it restores the status page after a reload.
const KEEP_ADDRESS = { skipLocationChange: true };

export function eventStatusRedirect(router: Router, status: EventStatus): RedirectCommand {
  return new RedirectCommand(router.createUrlTree(['/', status]), KEEP_ADDRESS);
}

/** Leaves the current guest page for a status page. Call it from an injection context. */
export function injectEventStatusPage(): (status: EventStatus) => void {
  const router = inject(Router);
  return (status) => void router.navigate(['/', status], KEEP_ADDRESS);
}
