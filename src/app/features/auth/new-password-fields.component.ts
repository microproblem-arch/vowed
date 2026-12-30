import { Component, input, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import {
  MINIMUM_PASSWORD_LENGTH,
  passwordMessage,
  type NewPasswordForm,
} from '../../core/auth/password-rules';

/** A new password, typed twice. */
@Component({
  selector: 'app-new-password-fields',
  imports: [ReactiveFormsModule],
  template: `
    <ng-container [formGroup]="form()">
      <label for="new-password">Password</label>
      <p id="new-password-hint" class="field-hint">
        At least {{ minimumLength }} characters, with a letter and a number.
      </p>
      <input
        id="new-password"
        class="vw-input"
        formControlName="password"
        autocomplete="new-password"
        [type]="showPasswords() ? 'text' : 'password'"
        [attr.aria-invalid]="passwordError() ? true : null"
        [attr.aria-describedby]="
          passwordError() ? 'new-password-hint new-password-error' : 'new-password-hint'
        "
      />
      @if (passwordError()) {
        <p id="new-password-error" class="field-error">{{ passwordError() }}</p>
      }

      <label for="password-confirmation">Confirm password</label>
      <input
        id="password-confirmation"
        class="vw-input"
        formControlName="confirmation"
        autocomplete="new-password"
        [type]="showPasswords() ? 'text' : 'password'"
        [attr.aria-invalid]="confirmationError() ? true : null"
        [attr.aria-describedby]="confirmationError() ? 'password-confirmation-error' : null"
      />
      @if (confirmationError()) {
        <p id="password-confirmation-error" class="field-error">{{ confirmationError() }}</p>
      }

      <label class="show-passwords">
        <input
          type="checkbox"
          [checked]="showPasswords()"
          (change)="showPasswords.set(!showPasswords())"
        />
        Show passwords
      </label>
    </ng-container>
  `,
  styleUrl: './new-password-fields.component.scss',
})
export class NewPasswordFieldsComponent {
  readonly form = input.required<NewPasswordForm>();
  protected readonly minimumLength = MINIMUM_PASSWORD_LENGTH;
  protected readonly showPasswords = signal(false);

  protected passwordError(): string {
    const control = this.form().controls.password;
    return control.touched ? passwordMessage(control.errors) : '';
  }

  protected confirmationError(): string {
    const control = this.form().controls.confirmation;
    if (!control.touched) {
      return '';
    }
    if (!control.value) {
      return 'Re-enter your password.';
    }
    return this.form().hasError('mismatch') ? 'The passwords do not match.' : '';
  }
}
