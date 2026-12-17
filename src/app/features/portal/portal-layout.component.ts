import { DatePipe } from '@angular/common';
import { Component, computed, effect, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import {
  ActivatedRoute,
  NavigationEnd,
  Route,
  Router,
  RouterLink,
  RouterLinkActive,
  RouterOutlet,
} from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { portalAccessDestination } from '../../core/auth/portal-access.guard';
import { coupleNames, eventDate } from '../../core/models/wedding-event.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { filter } from 'rxjs';
import { SELECTED_EVENT } from '../couple/couple-sample';

@Component({
  imports: [
    DatePipe,
    IconComponent,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    SampleBadgeComponent,
    StatusChipComponent,
  ],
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
  private readonly pages =
    this.route.routeConfig?.children?.filter(
      (page) => page.path && page.title && !page.path.includes('/'),
    ) ?? [];
  /** Admin pages, or the Couple's account pages. */
  protected readonly mainPages = this.pages.filter((page) => navGroup(page) !== 'event');
  /** Couple pages about the selected event, listed under the event card. */
  protected readonly eventPages = this.pages.filter((page) => navGroup(page) === 'event');
  // SAMPLE: the Couple portal shows a sample event until it reads the customer's events.
  protected readonly event = SELECTED_EVENT.event;
  protected readonly eventNames = coupleNames(this.event);
  protected readonly eventDate = eventDate(this.event);
  protected readonly accountName = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized' ? state.profile.fullName : '';
  });
  protected readonly accountInitial = computed(() => this.accountName().trim().charAt(0) || '·');
  protected readonly signingOut = signal(false);
  protected readonly logoutError = signal('');
  /** The navigation menu on phones; from tablet width the sidebar is always shown. */
  protected readonly menuOpen = signal(false);

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));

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

  protected closeMenu(toggle: HTMLButtonElement): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
      toggle.focus();
    }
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

function navGroup(page: Route): string | undefined {
  return page.data?.['navGroup'];
}
