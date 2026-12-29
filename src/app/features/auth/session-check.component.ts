import { Component, effect, inject } from '@angular/core';
import { Router } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { ConnectionProblemComponent } from './connection-problem.component';

/** Replaces a portal page until the session is verified, then opens the requested page. */
@Component({
  imports: [ConnectionProblemComponent],
  template: '<main><app-connection-problem /></main>',
})
export class SessionCheckComponent {
  constructor() {
    const auth = inject(AuthService);
    const router = inject(Router);
    const info = router.currentNavigation()?.extras.info as { requestedUrl?: string } | undefined;
    const requestedUrl = info?.requestedUrl ?? '/';

    effect(() => {
      const { status } = auth.state();
      if (status !== 'checking' && status !== 'unavailable') {
        // The guard of the requested page decides what this account may open.
        void router.navigateByUrl(requestedUrl, { replaceUrl: true });
      }
    });
  }
}
