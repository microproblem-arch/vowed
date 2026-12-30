import {
  FormControl,
  FormGroup,
  type ValidationErrors,
  type ValidatorFn,
  Validators,
} from '@angular/forms';

// Mirrors minimum_password_length and password_requirements in supabase/config.jsonc. Auth stays the
// authority and reports a weak password if a hosted project is configured more strictly.
export const MINIMUM_PASSWORD_LENGTH = 10;
// Supabase Auth rejects passwords longer than 72 bytes of UTF-8.
export const MAXIMUM_PASSWORD_BYTES = 72;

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

/** A new password, typed twice. */
export const newPasswordForm = () =>
  new FormGroup(
    {
      password: new FormControl('', { nonNullable: true, validators: passwordValidator }),
      confirmation: new FormControl('', { nonNullable: true, validators: Validators.required }),
    },
    { validators: matchingPasswordsValidator },
  );
export type NewPasswordForm = ReturnType<typeof newPasswordForm>;

/** For a password that passed the rules here and was still refused by Auth. */
export const WEAK_PASSWORD_MESSAGE =
  'This password does not meet the account requirements. Choose a longer one with letters and numbers.';

export function passwordMessage(errors: ValidationErrors | null): string {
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
