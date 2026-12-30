import { DatePipe } from '@angular/common';
import {
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  linkedSignal,
  signal,
  viewChild,
} from '@angular/core';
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
import { AuthService, type AuthState } from '../../core/auth/auth.service';
import { portalAccessDestination } from '../../core/auth/portal-access.guard';
import { AccountChangedComponent } from '../auth/account-changed.component';
import { ConnectionProblemComponent } from '../auth/connection-problem.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { filter, skip } from 'rxjs';
import { CoupleEventStore } from '../couple/couple-event.store';
import { eventTitle } from '../couple/event-setup';
import { EVENT_STAGE } from '../events/event-feedback';

@Component({
  imports: [
    AccountChangedComponent,
    ConnectionProblemComponent,
    DatePipe,
    IconComponent,
    RouterLink,
    RouterLinkActive,
    RouterOutlet,
    StatusChipComponent,
  ],
  // Created only when a Couple page asks for it.
  providers: [CoupleEventStore],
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
  /** Couple pages about the selected event, listed when there is one. */
  protected readonly eventPages = this.pages.filter((page) => navGroup(page) === 'event');
  protected readonly selectedEvent = this.isCouplePortal
    ? inject(CoupleEventStore).selected
    : signal(null);
  protected readonly eventTitle = eventTitle;
  protected readonly stages = EVENT_STAGE;
  /** The account that this page was opened for. Its data must never appear for another account. */
  private readonly openedBy = this.currentUserId();
  /** The page stays in memory while it is hidden, so unsaved input survives a short outage. */
  protected readonly isVerified = computed(() => {
    const userId = this.currentUserId();
    return userId !== null && userId === this.openedBy;
  });
  protected readonly otherAccount = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized' && !this.isVerified() ? state.profile : null;
  });
  /** Stays true while a retry is running. */
  protected readonly connectionLost = linkedSignal<AuthState, boolean>({
    source: this.auth.state,
    computation: ({ status }, previous) =>
      status === 'checking' ? (previous?.value ?? false) : status === 'unavailable',
  });
  protected readonly accountName = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized' ? state.profile.fullName : '';
  });
  protected readonly accountInitial = computed(() => this.accountName().trim().charAt(0) || '·');
  protected readonly signingOut = signal(false);
  protected readonly logoutError = signal('');
  private readonly logoutDialog = viewChild.required<ElementRef<HTMLDialogElement>>('logoutDialog');
  /** The navigation menu on phones; from tablet width the sidebar is always shown. */
  protected readonly menuOpen = signal(false);

  constructor() {
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        takeUntilDestroyed(),
      )
      .subscribe(() => this.menuOpen.set(false));

    // The guard has just verified the first page. Later pages check again, so an ended session or
    // a deactivated account does not keep browsing pages that only look empty.
    this.router.events
      .pipe(
        filter((event) => event instanceof NavigationEnd),
        skip(1),
        takeUntilDestroyed(),
      )
      .subscribe(() => void this.auth.recheck());

    effect(() => {
      if (!this.isVerified()) {
        // An open dialog would block the notice that replaces the page.
        this.logoutDialog().nativeElement.close();
      }
    });

    effect(() => {
      const state = this.auth.state();
      if (state.status === 'signed-out') {
        if (!this.signingOut()) {
          void this.router.navigate(['/login'], {
            queryParams: { access: 'ended' },
            replaceUrl: true,
          });
        }
        return;
      }
      if (
        state.status === 'denied' ||
        state.status === 'no-profile' ||
        (state.status === 'authorized' && !this.otherAccount())
      ) {
        const requiredRole = this.route.data['requiredRole'];
        const destination = portalAccessDestination(this.router, state, requiredRole);
        if (destination !== true) {
          void this.router.navigateByUrl(destination, { replaceUrl: true });
        }
      }
    });
  }

  private currentUserId(): string | null {
    const state = this.auth.state();
    return state.status === 'authorized' ? state.userId : null;
  }

  protected closeMenu(toggle: HTMLButtonElement): void {
    if (this.menuOpen()) {
      this.menuOpen.set(false);
      toggle.focus();
    }
  }

  protected askToLogOut(): void {
    this.logoutError.set('');
    this.logoutDialog().nativeElement.showModal();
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
