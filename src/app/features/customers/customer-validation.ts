import type { ValidationErrors, ValidatorFn } from '@angular/forms';

// These rules mirror the backend so Admins see problems before submitting.
// The Edge Function and RPCs still enforce them.
export const CUSTOMER_NAME_MAX_LENGTH = 120;
export const CUSTOMER_EMAIL_MAX_LENGTH = 254;
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export const customerNameValidator: ValidatorFn = (control) => {
  const name = String(control.value ?? '').trim();
  if (!name) {
    return { required: true };
  }
  // The backend counts characters, not UTF-16 code units.
  return Array.from(name).length > CUSTOMER_NAME_MAX_LENGTH ? { tooLong: true } : null;
};

export const customerEmailValidator: ValidatorFn = (control) => {
  const email = String(control.value ?? '').trim();
  if (!email) {
    return { required: true };
  }
  if (email.length > CUSTOMER_EMAIL_MAX_LENGTH) {
    return { tooLong: true };
  }
  return EMAIL_PATTERN.test(email) ? null : { email: true };
};

export function customerNameMessage(errors: ValidationErrors | null): string {
  if (errors?.['required']) {
    return 'Enter the customer’s full name.';
  }
  return errors?.['tooLong'] ? `Use ${CUSTOMER_NAME_MAX_LENGTH} characters or fewer.` : '';
}

export function customerEmailMessage(errors: ValidationErrors | null): string {
  if (errors?.['required']) {
    return 'Enter the customer’s email address.';
  }
  if (errors?.['tooLong']) {
    return `Use ${CUSTOMER_EMAIL_MAX_LENGTH} characters or fewer.`;
  }
  return errors?.['email'] ? 'Enter an email address in the format name@example.com.' : '';
}
