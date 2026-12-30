import { Component, DestroyRef, inject, resource, signal, viewChild } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AccountCodeService } from '../../core/auth/account-code.service';
import { AuthService } from '../../core/auth/auth.service';
import { PORTAL_PATH_BY_ROLE, type PortalRole } from '../../core/auth/portal-role';
import { DEMO_ACCESS } from '../../core/demo/demo-access';
import { HUMAN_CHECK_MESSAGE, HumanCheckComponent } from '../../shared/ui/human-check.component';
import { IconComponent } from '../../shared/ui/icon.component';
import { AuthLayoutComponent } from './auth-layout.component';

@Component({
  imports: [AuthLayoutComponent, HumanCheckComponent, IconComponent, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  /** Present only in the client demo build, which signs in without a password. */
  protected readonly demoAccess = inject(DEMO_ACCESS, { optional: true });
  private readonly registrationStatus = this.demoAccess
    ? null
    : inject(AccountCodeService).registrationStatus();
  /** Undefined until Auth answered. Not shown in the demo, which has no accounts. */
  protected readonly registration = resource({
    loader: async () => (await this.registrationStatus) ?? undefined,
  }).value;
  protected readonly submitting = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly error = signal(this.initialMessage());

  /** Missing only in the demo. */
  private readonly humanCheck = viewChild(HumanCheckComponent);

  constructor() {
    this.destroyRef.onDestroy(() => this.auth.cancelLogin());
  }

  protected async enterDemo(role: PortalRole): Promise<void> {
    this.demoAccess?.enter(role);
    await this.router.navigate(['/', PORTAL_PATH_BY_ROLE[role]], { replaceUrl: true });
  }

  protected async signIn(
    event: SubmitEvent,
    emailInput: HTMLInputElement,
    passwordInput: HTMLInputElement,
  ): Promise<void> {
    event.preventDefault();
    if (this.submitting() || !emailInput.validity.valid || !passwordInput.validity.valid) {
      return;
    }

    this.submitting.set(true);
    this.error.set('');
    // A failed security check says nothing about the password, so only "Log in" is needed again.
    let keepPassword = false;

    try {
      const check = await this.humanCheck()?.check();
      if (check?.status !== 'passed') {
        keepPassword = true;
        if (check && check.status !== 'left') {
          this.error.set(HUMAN_CHECK_MESSAGE[check.status]);
        }
        return;
      }
      const result = await this.auth.signIn(
        emailInput.value.trim(),
        passwordInput.value,
        check.token,
      );
      if (this.destroyRef.destroyed) {
        return;
      }
      switch (result.status) {
        case 'authorized':
          await this.router.navigate(['/', PORTAL_PATH_BY_ROLE[result.profile.role]], {
            replaceUrl: true,
          });
          break;
        case 'invalid-credentials':
          this.error.set('Check your email and password and try again.');
          break;
        case 'check-failed':
          keepPassword = true;
          this.error.set(HUMAN_CHECK_MESSAGE.failed);
          break;
        case 'deactivated':
          this.error.set('This account is deactivated. Contact Vowed for help.');
          break;
        case 'denied':
          this.error.set('This account does not have portal access.');
          break;
        case 'no-profile':
          await this.router.navigate(['/register'], { replaceUrl: true });
          break;
        case 'superseded':
          break;
        default:
          this.error.set('Unable to sign in. Please try again.');
      }
    } finally {
      if (!keepPassword) {
        passwordInput.value = '';
      }
      this.submitting.set(false);
    }
  }

  private initialMessage(): string {
    if (this.query.get('logout') === 'unconfirmed') {
      return 'Browser logout completed. Server confirmation is unavailable.';
    }
    switch (this.query.get('access')) {
      case 'denied':
        return 'Access to that portal was denied. Sign in with an authorized account.';
      case 'ended':
        return 'You are no longer logged in. Log in again to continue.';
      default:
        return '';
    }
  }
}
