import { Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PORTAL_PATH_BY_ROLE, type PortalRole } from '../../core/auth/portal-role';
import { DEMO_ACCESS } from '../../core/demo/demo-access';
import { IconComponent } from '../../shared/ui/icon.component';

const REGISTRATION_NOT_FINISHED =
  'Your registration is not finished, so there is no portal yet. Contact Vowed for help.';

@Component({
  imports: [IconComponent, RouterLink],
  templateUrl: './login.component.html',
  styleUrl: './login.component.scss',
})
export class LoginComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;

  /** Present only in the client demo build, which signs in without a password. */
  protected readonly demoAccess = inject(DEMO_ACCESS, { optional: true });
  protected readonly submitting = signal(false);
  protected readonly showPassword = signal(false);
  protected readonly error = signal(this.initialMessage());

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

    try {
      const result = await this.auth.signIn(emailInput.value.trim(), passwordInput.value);
      switch (result.status) {
        case 'authorized':
          await this.router.navigate(['/', PORTAL_PATH_BY_ROLE[result.profile.role]], {
            replaceUrl: true,
          });
          break;
        case 'invalid-credentials':
          this.error.set('Check your email and password and try again.');
          break;
        case 'deactivated':
          this.error.set('This account is deactivated. Contact Vowed for help.');
          break;
        case 'denied':
          this.error.set('This account does not have portal access.');
          break;
        case 'no-profile':
          this.error.set(REGISTRATION_NOT_FINISHED);
          break;
        default:
          this.error.set('Unable to sign in. Please try again.');
      }
    } finally {
      passwordInput.value = '';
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
      case 'no-profile':
        return REGISTRATION_NOT_FINISHED;
      case 'ended':
        return 'You are no longer logged in. Log in again to continue.';
      default:
        return '';
    }
  }
}
