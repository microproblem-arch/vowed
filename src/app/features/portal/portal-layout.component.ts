import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import {
  ActivatedRoute,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { portalAccessDestination } from '../../core/auth/portal-access.guard';
import { SAMPLE_EVENT } from '../couple/couple-dashboard.sample';
import { PortalIconComponent } from './portal-icon.component';

@Component({
  imports: [DatePipe, PortalIconComponent, RouterLink, RouterLinkActive, RouterOutlet],
  templateUrl: './portal-layout.component.html',
  styleUrl: './portal-layout.component.scss',
})
export class PortalLayoutComponent {
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly router = inject(Router);
  private readonly auth = inject(AuthService);

  protected readonly title = this.route.title;
  protected readonly isCouplePortal = this.route.data['requiredRole'] === 'COUPLE';
  // Only top-level sections appear in the navigation. Nested pages such as
  // `customers/:customerId` stay under their section's link.
  protected readonly pages =
    this.route.routeConfig?.children?.filter(
      (page) => page.path && page.title && !page.path.includes('/'),
    ) ?? [];
  // Placeholder until the Couple portal reads the customer's event.
  protected readonly event = SAMPLE_EVENT;
  protected readonly accountName = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized' ? state.profile.fullName : '';
  });
  protected readonly accountInitial = computed(() => this.accountName().trim().charAt(0) || '·');
  protected readonly signingOut = signal(false);
  protected readonly logoutError = signal('');

  constructor() {
    effect(() => {
      const state = this.auth.state();
      if (state.status === 'checking' || (state.status === 'signed-out' && this.signingOut())) {
        return;
      }

      const destination = portalAccessDestination(
        this.router,
        state,
        this.route.data['requiredRole'],
      );
      if (destination !== true) {
        void this.router.navigateByUrl(destination, { replaceUrl: true });
      }
    });
  }

  protected async signOut(): Promise<void> {
    if (this.signingOut()) {
      return;
    }
    this.signingOut.set(true);
    this.logoutError.set('');

    try {
      const revoked = await this.auth.signOut();
      if (revoked || this.auth.state().status === 'signed-out') {
        // The SDK can clear this browser before it receives server confirmation.
        await this.router.navigate(['/login'], {
          replaceUrl: true,
          queryParams: revoked ? {} : { logout: 'unconfirmed' },
        });
      } else {
        this.logoutError.set('Unable to log out. Please try again.');
      }
    } finally {
      this.signingOut.set(false);
    }
  }
}
