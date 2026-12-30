import { Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService, type ReadyAuthState } from '../../core/auth/auth.service';
import {
  newPasswordForm,
  passwordMessage,
  WEAK_PASSWORD_MESSAGE,
} from '../../core/auth/password-rules';
import { PORTAL_PATH_BY_ROLE } from '../../core/auth/portal-role';
import { AuthLayoutComponent } from './auth-layout.component';
import { NewPasswordFieldsComponent } from './new-password-fields.component';

type View =
  'checking' | 'form' | 'signed-in' | 'activated' | 'invalid-link' | 'not-customer' | 'unavailable';

@Component({
  imports: [AuthLayoutComponent, NewPasswordFieldsComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './activate-account.component.html',
  styleUrl: './activate-account.component.scss',
})
export class ActivateAccountComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly destroyRef = inject(DestroyRef);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly tokenHash = this.query.get('token_hash') ?? '';
  // The token can be exchanged only once. After that, a retry only sets the password.
  private invitationVerified = false;

  protected readonly view = signal<View>('checking');
  protected readonly submitting = signal(false);
  /** The account that is already logged in in this browser, if it has a portal. */
  protected readonly currentAccount = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized'
      ? { name: state.profile.fullName, portal: `/${PORTAL_PATH_BY_ROLE[state.profile.role]}` }
      : null;
  });
  protected readonly error = signal('');
  protected readonly form = newPasswordForm();

  constructor() {
    this.destroyRef.onDestroy(() => {
      this.auth.cancelLogin();
      this.form.reset();
    });

    if (!this.tokenHash || this.query.get('type') !== 'invite') {
      this.view.set('invalid-link');
    } else {
      void this.showViewFor(this.auth.whenReady());
    }
  }

  protected retry(): void {
    void this.showViewFor(this.auth.recheck());
  }

  private async showViewFor(check: Promise<ReadyAuthState>): Promise<void> {
    this.view.set('checking');
    const { status } = await check;
    switch (status) {
      case 'signed-out':
        this.view.set('form');
        break;
      case 'unavailable':
        this.view.set('unavailable');
        break;
      default:
        // Opening a link must not end this login. The invitation is used only when asked for, and
        // its password is set through a separate session, never on the account logged in here.
        this.view.set('signed-in');
    }
  }

  protected async activate(): Promise<void> {
    if (this.submitting()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.error.set('');
    try {
      if (!this.invitationVerified) {
        const invitation = await this.auth.verifyInvitation(this.tokenHash);
        if (invitation === 'invalid-link' || invitation === 'not-customer') {
          this.view.set(invitation);
          return;
        }
        if (invitation === 'unavailable') {
          this.error.set('Your invitation could not be checked. Try again shortly.');
          return;
        }
        this.invitationVerified = true;
      }

      const result = await this.auth.setPassword(this.form.controls.password.value);
      if (this.destroyRef.destroyed) {
        return;
      }
      switch (result) {
        case 'saved':
          await this.router.navigate(['/', PORTAL_PATH_BY_ROLE.COUPLE], { replaceUrl: true });
          break;
        case 'saved-other-login':
          this.form.reset();
          this.view.set('activated');
          break;
        case 'invalid-link':
          this.view.set('invalid-link');
          break;
        case 'weak-password':
          this.error.set(WEAK_PASSWORD_MESSAGE);
          break;
        case 'too-long':
          this.error.set(passwordMessage({ tooLong: true }));
          break;
        default:
          this.error.set('Your password could not be saved. Try again.');
      }
    } finally {
      this.submitting.set(false);
    }
  }
}
