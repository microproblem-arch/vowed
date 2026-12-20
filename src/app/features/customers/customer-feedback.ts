import type { StatusKind } from '../../shared/ui/status-chip.component';
import type { Customer, CustomerErrorKind, InvitationStatus } from './customer.service';

export const INVITATION_LABELS: Record<InvitationStatus, string> = {
  PENDING: 'Invitation not confirmed',
  SENT: 'Invitation sent',
  FAILED: 'Invitation failed',
  ACTIVATED: 'Activated',
  UNKNOWN: 'Activation unknown',
};

export const INVITATION_HELP: Record<InvitationStatus, string> = {
  PENDING:
    'The email service did not confirm the last request, so the email may not have been sent.',
  SENT: 'The email was accepted for sending. Delivery is not tracked, so check with the customer.',
  FAILED: 'The email service did not accept the last invitation, so it was not sent.',
  ACTIVATED: 'The customer has set a password.',
  UNKNOWN: 'This account is older than invitation tracking, or it was not created by invitation.',
};

const INVITATION_KINDS: Record<InvitationStatus, StatusKind> = {
  PENDING: 'running-low',
  SENT: 'draft',
  FAILED: 'full',
  ACTIVATED: 'active',
  UNKNOWN: 'hidden',
};

/** One chip for the list. Deactivation matters more than the invitation. */
export function customerStatus(customer: Customer): { kind: StatusKind; label: string } {
  return customer.isActive
    ? {
        kind: INVITATION_KINDS[customer.invitationStatus],
        label: INVITATION_LABELS[customer.invitationStatus],
      }
    : { kind: 'hidden', label: 'Deactivated' };
}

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
  'resend-not-allowed':
    'This customer cannot be invited again. They may have activated the account already. Reload the page to see the current status.',
  'resend-too-soon':
    'An invitation was requested a few minutes ago. Wait 5 minutes between invitations.',
  'resend-unknown':
    'No response was received, so the invitation may have been sent. Reload the page to see the current status.',
  'has-records':
    'This customer has events or booking requests, so the account cannot be deleted. Deactivate it instead.',
  unavailable: 'Customer records are unavailable right now. Try again shortly.',
};
