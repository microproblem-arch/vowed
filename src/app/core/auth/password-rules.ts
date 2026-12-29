import { FormGroup, type ValidationErrors, type ValidatorFn } from '@angular/forms';

// Mirrors minimum_password_length and password_requirements in supabase/config.jsonc. Auth stays the
// authority and reports a weak password if a hosted project is configured more strictly.
export const MINIMUM_PASSWORD_LENGTH = 10;
// Supabase Auth rejects passwords longer than 72 bytes of UTF-8.
export const MAXIMUM_PASSWORD_BYTES = 72;

export const passwordValidator: ValidatorFn = (control) => {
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

export const matchingPasswordsValidator: ValidatorFn = (group) => {
  const { password, confirmation } = (group as FormGroup).getRawValue();
  return confirmation && password !== confirmation ? { mismatch: true } : null;
};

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
