import type { CustomerErrorKind } from './customer.service';

export const CUSTOMER_ERROR_MESSAGES: Record<CustomerErrorKind, string> = {
  'invalid-input': 'The details were not accepted. Check them and try again.',
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  'not-found': 'This customer could not be found. Check the link or return to the customer list.',
  'email-exists':
    'An account already uses this email address. If this customer already exists, find them in the customer list.',
  'creation-failed': 'The customer account could not be created and nothing was saved. Try again.',
  'review-required':
    'Account creation could not be confirmed. An operator must review this request before anyone submits this customer again.',
  'outcome-unknown':
    'No response was received, so it is unclear whether the customer was created. Check the customer list before trying again.',
  unavailable: 'Customer records are unavailable right now. Try again shortly.',
};
