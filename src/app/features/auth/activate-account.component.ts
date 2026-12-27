import { Component, inject, signal } from '@angular/core';
import {
  FormControl,
  FormGroup,
  ReactiveFormsModule,
  type ValidationErrors,
  type ValidatorFn,
} from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { PORTAL_PATH_BY_ROLE } from '../../core/auth/portal-role';
import { IconComponent } from '../../shared/ui/icon.component';

// Mirrors minimum_password_length and password_requirements in supabase/config.jsonc. Auth stays the
// authority and reports a weak password if a hosted project is configured more strictly.
export const MINIMUM_PASSWORD_LENGTH = 10;
// Supabase Auth rejects passwords longer than 72 bytes of UTF-8.
export const MAXIMUM_PASSWORD_BYTES = 72;

type View = 'checking' | 'form' | 'signed-in' | 'invalid-link' | 'not-customer' | 'unavailable';

const passwordValidator: ValidatorFn = (control) => {
  const password = String(control.value ?? '');
  if (!password) {
    return { required: true };
  }
  if (password.length < MINIMUM_PASSWORD_LENGTH) {
    return { tooShort: true };
  }
  // Auth counts only the letters A to Z.
  if (!/[a-z]/i.test(password) || !/[0-9]/.test(password)) {
    return { tooSimple: true };
  }
  return new TextEncoder().encode(password).length > MAXIMUM_PASSWORD_BYTES
    ? { tooLong: true }
    : null;
};

const matchingPasswordsValidator: ValidatorFn = (group) => {
  const { password, confirmation } = (group as FormGroup).getRawValue();
  return confirmation && password !== confirmation ? { mismatch: true } : null;
};

@Component({
  imports: [IconComponent, ReactiveFormsModule, RouterLink],
  templateUrl: './activate-account.component.html',
  styleUrl: './activate-account.component.scss',
})
export class ActivateAccountComponent {
  private readonly auth = inject(AuthService);
  private readonly router = inject(Router);
  private readonly query = inject(ActivatedRoute).snapshot.queryParamMap;
  private readonly tokenHash = this.query.get('token_hash') ?? '';
  // The token can be exchanged only once. After that, a retry only sets the password.
  private invitationVerified = false;

  protected readonly minimumLength = MINIMUM_PASSWORD_LENGTH;
  protected readonly view = signal<View>('checking');
  protected readonly submitting = signal(false);
  protected readonly signingOut = signal(false);
  protected readonly showPasswords = signal(false);
  protected readonly error = signal('');
  protected readonly form = new FormGroup(
    {
      password: new FormControl('', { nonNullable: true, validators: passwordValidator }),
      confirmation: new FormControl('', { nonNullable: true }),
    },
    { validators: matchingPasswordsValidator },
  );

  constructor() {
    if (!this.tokenHash || this.query.get('type') !== 'invite') {
      this.view.set('invalid-link');
    } else {
      void this.checkExistingSession();
    }
  }

  protected async checkExistingSession(): Promise<void> {
    this.view.set('checking');
    const state = await this.auth.whenReady();
    switch (state.status) {
      case 'signed-out':
        this.view.set('form');
        break;
      case 'unavailable':
        this.view.set('unavailable');
        break;
      default:
        // An existing session must end first, so this page never changes the password of
        // whichever account is already signed in.
        this.view.set('signed-in');
    }
  }

  protected async signOutAndContinue(): Promise<void> {
    if (this.signingOut()) {
      return;
    }
    this.signingOut.set(true);
    this.error.set('');
    try {
      await this.auth.signOut();
      if (this.auth.state().status === 'signed-out') {
        this.view.set('form');
      } else {
        this.error.set('Unable to log out. Please try again.');
      }
    } finally {
      this.signingOut.set(false);
    }
  }

  protected passwordError(): string {
    const control = this.form.controls.password;
    return control.touched ? passwordMessage(control.errors) : '';
  }

  protected confirmationError(): string {
    const control = this.form.controls.confirmation;
    if (!control.touched) {
      return '';
    }
    if (!control.value) {
      return 'Re-enter your password.';
    }
    return this.form.hasError('mismatch') ? 'The passwords do not match.' : '';
  }

  protected async activate(): Promise<void> {
    if (this.submitting()) {
      return;
    }
    if (this.form.invalid || !this.form.controls.confirmation.value) {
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
      switch (result) {
        case 'saved':
          await this.router.navigate(['/', PORTAL_PATH_BY_ROLE.COUPLE], { replaceUrl: true });
          break;
        case 'weak-password':
          this.error.set(
            'This password does not meet the account requirements. Choose a longer one with letters and numbers.',
          );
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

function passwordMessage(errors: ValidationErrors | null): string {
  if (errors?.['required']) {
    return 'Enter a password.';
  }
  if (errors?.['tooShort']) {
    return `Use at least ${MINIMUM_PASSWORD_LENGTH} characters.`;
  }
  if (errors?.['tooSimple']) {
    return 'Use at least one letter from A to Z and one number.';
  }
  return errors?.['tooLong']
    ? `Use a shorter password. The limit is ${MAXIMUM_PASSWORD_BYTES} bytes, and accented letters and emoji count as more than one.`
    : '';
}
