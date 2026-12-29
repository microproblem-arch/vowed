import { Injectable, inject } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';

export const CUSTOMER_PAGE_SIZE = 25;

/** SENT means that the email was accepted for sending. Delivery is not tracked. */
export type InvitationStatus = 'PENDING' | 'SENT' | 'FAILED' | 'ACTIVATED' | 'UNKNOWN';

export interface Customer {
  userId: string;
  email: string;
  fullName: string;
  createdAt: string;
  isActive: boolean;
  invitationStatus: InvitationStatus;
  invitationSentAt: string | null;
  activatedAt: string | null;
  // The backend decides which actions are allowed, and checks again when they are used.
  canResendInvitation: boolean;
  /** The earliest time for another invitation, or null when none was requested yet. */
  resendAvailableAt: string | null;
  canDelete: boolean;
  /** The customer created the account on the website, so no invitation was sent. */
  selfRegistered: boolean;
}

export interface CustomerPage {
  customers: Customer[];
  hasNextPage: boolean;
}

export type CreatedCustomer = Pick<Customer, 'userId' | 'email' | 'fullName' | 'invitationStatus'>;

export interface NewCustomer {
  fullName: string;
  email: string;
}

export type CustomerErrorKind =
  | 'invalid-input'
  | 'signed-out'
  | 'forbidden'
  | 'not-found'
  | 'email-exists'
  /** The backend confirmed that no account was saved. */
  | 'creation-failed'
  /** The backend could not confirm whether the account was saved. */
  | 'review-required'
  /** No backend response arrived for a create request, so the account may exist. */
  | 'outcome-unknown'
  /** The customer already activated the account, is deactivated, or may have a password. */
  | 'resend-not-allowed'
  | 'resend-too-soon'
  /** No backend response arrived for a resend request, so the email may have been sent. */
  | 'resend-unknown'
  /** The customer has events or booking requests, so the account cannot be deleted. */
  | 'has-records'
  | 'unavailable';

export interface CustomerError {
  kind: CustomerErrorKind;
  requestId?: string;
}

export type CustomerResult<T> = { ok: true; value: T } | { ok: false; error: CustomerError };

interface CustomerRow {
  user_id: string;
  email: string;
  full_name: string;
  created_at: string;
  is_active: boolean;
  invitation_status: InvitationStatus;
  invitation_sent_at: string | null;
  activated_at: string | null;
  can_resend_invitation: boolean;
  resend_available_at: string | null;
  can_delete: boolean;
  self_registered: boolean;
}

type CreateCustomerResponse = Pick<
  CustomerRow,
  'user_id' | 'email' | 'full_name' | 'invitation_status'
>;

/** The Edge Function's error body. Fields are optional because a gateway may answer instead. */
interface FunctionErrorBody {
  code?: unknown;
  request_id?: unknown;
}

/** Calls the customer API documented in supabase/README.md. The backend enforces Admin access. */
@Injectable({ providedIn: 'root' })
export class CustomerService {
  private readonly client = inject(SUPABASE_CLIENT);

  async listCustomers(offset: number): Promise<CustomerResult<CustomerPage>> {
    // The API returns no total count, so one extra row shows whether a next page exists.
    const { data, error, status } = await this.client.rpc('list_customers', {
      page_limit: CUSTOMER_PAGE_SIZE + 1,
      page_offset: offset,
    });
    if (error) {
      const failure = rpcError(status);
      // A 404 here means the RPC itself is missing, not a missing customer.
      return { ok: false, error: failure.kind === 'not-found' ? { kind: 'unavailable' } : failure };
    }

    const rows = data as CustomerRow[];
    return {
      ok: true,
      value: {
        customers: rows.slice(0, CUSTOMER_PAGE_SIZE).map(toCustomer),
        hasNextPage: rows.length > CUSTOMER_PAGE_SIZE,
      },
    };
  }

  async getCustomer(customerId: string): Promise<CustomerResult<Customer>> {
    const { data, error, status } = await this.client.rpc('get_customer', {
      customer_id: customerId,
    });
    if (error) {
      const failure = rpcError(status);
      // The ID is the only input, so a rejected ID (such as a malformed link) means no such customer.
      return {
        ok: false,
        error: failure.kind === 'invalid-input' ? { kind: 'not-found' } : failure,
      };
    }
    return singleCustomer(data);
  }

  async updateCustomerName(
    customerId: string,
    fullName: string,
  ): Promise<CustomerResult<Customer>> {
    const { data, error, status } = await this.client.rpc('update_customer', {
      customer_id: customerId,
      new_full_name: fullName,
    });
    return error ? { ok: false, error: rpcError(status) } : singleCustomer(data);
  }

  async createCustomer(customer: NewCustomer): Promise<CustomerResult<CreatedCustomer>> {
    try {
      const { data, error } = await this.client.functions.invoke<CreateCustomerResponse>(
        'create-customer',
        { body: { email: customer.email, full_name: customer.fullName } },
      );
      if (error) {
        return { ok: false, error: await createCustomerError(error) };
      }
      if (!data) {
        return { ok: false, error: { kind: 'outcome-unknown' } };
      }
      return {
        ok: true,
        value: {
          userId: data.user_id,
          email: data.email,
          fullName: data.full_name,
          invitationStatus: data.invitation_status,
        },
      };
    } catch {
      return { ok: false, error: { kind: 'outcome-unknown' } };
    }
  }

  /** Returns whether the email was accepted for sending. Reload the customer to see the new status. */
  async resendInvitation(customerId: string): Promise<CustomerResult<InvitationStatus>> {
    try {
      const { data, error } = await this.client.functions.invoke<{
        invitation_status: InvitationStatus;
      }>('resend-invitation', { body: { customer_id: customerId } });
      if (error) {
        return { ok: false, error: await resendInvitationError(error) };
      }
      return data
        ? { ok: true, value: data.invitation_status }
        : { ok: false, error: { kind: 'resend-unknown' } };
    } catch {
      return { ok: false, error: { kind: 'resend-unknown' } };
    }
  }

  async setCustomerActive(customerId: string, active: boolean): Promise<CustomerResult<Customer>> {
    const { data, error, status } = await this.client.rpc('set_customer_active', {
      customer_id: customerId,
      active,
    });
    return error ? { ok: false, error: rpcError(status) } : singleCustomer(data);
  }

  /** Permanently removes a customer who has no events or booking requests. */
  async deleteCustomer(customerId: string): Promise<CustomerResult<void>> {
    const { error, status } = await this.client.rpc('delete_customer', {
      customer_id: customerId,
    });
    return error ? { ok: false, error: rpcError(status) } : { ok: true, value: undefined };
  }
}

function toCustomer(row: CustomerRow): Customer {
  return {
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name,
    createdAt: row.created_at,
    isActive: row.is_active,
    invitationStatus: row.invitation_status,
    invitationSentAt: row.invitation_sent_at,
    activatedAt: row.activated_at,
    canResendInvitation: row.can_resend_invitation,
    resendAvailableAt: row.resend_available_at,
    canDelete: row.can_delete,
    selfRegistered: row.self_registered,
  };
}

function singleCustomer(data: unknown): CustomerResult<Customer> {
  const [row] = data as CustomerRow[];
  return row ? { ok: true, value: toCustomer(row) } : { ok: false, error: { kind: 'not-found' } };
}

/**
 * PostgREST reports a session without access as 401 (anonymous) or 403 (signed in), and the
 * customer RPCs raise 400 for invalid input, 404 for a missing customer and 409 when a customer
 * with business records would be deleted.
 */
function rpcError(status: number): CustomerError {
  switch (status) {
    case 400:
      return { kind: 'invalid-input' };
    case 401:
      return { kind: 'signed-out' };
    case 403:
      return { kind: 'forbidden' };
    case 404:
      return { kind: 'not-found' };
    case 409:
      return { kind: 'has-records' };
    default:
      return { kind: 'unavailable' };
  }
}

async function resendInvitationError(error: unknown): Promise<CustomerError> {
  const body = error instanceof FunctionsHttpError ? await readErrorBody(error.context) : null;
  switch (body?.code) {
    case 'INVITATION_NOT_ALLOWED':
      return { kind: 'resend-not-allowed' };
    case 'INVITATION_TOO_SOON':
      return { kind: 'resend-too-soon' };
    case 'CUSTOMER_NOT_FOUND':
    case 'INVALID_CUSTOMER':
      return { kind: 'not-found' };
    case 'UNAUTHENTICATED':
      return { kind: 'signed-out' };
    case 'FORBIDDEN':
      return { kind: 'forbidden' };
    case 'AUTH_UNAVAILABLE':
    case 'SERVER_ERROR':
      return { kind: 'unavailable' };
    default:
      return { kind: 'resend-unknown' };
  }
}

async function createCustomerError(error: unknown): Promise<CustomerError> {
  // Network and relay failures carry no function response, so the account may or may not exist.
  if (!(error instanceof FunctionsHttpError)) {
    return { kind: 'outcome-unknown' };
  }

  const body = await readErrorBody(error.context);
  switch (body?.code) {
    case 'INVALID_CUSTOMER':
      return { kind: 'invalid-input' };
    case 'UNAUTHENTICATED':
      return { kind: 'signed-out' };
    case 'FORBIDDEN':
      return { kind: 'forbidden' };
    case 'EMAIL_EXISTS':
      return { kind: 'email-exists' };
    case 'AUTH_CREATE_FAILED':
    case 'PROFILE_CREATE_FAILED':
      return { kind: 'creation-failed' };
    case 'PROVISIONING_REVIEW_REQUIRED':
      return {
        kind: 'review-required',
        requestId: typeof body.request_id === 'string' ? body.request_id : undefined,
      };
    // These codes are returned before provisioning starts, so nothing was created.
    case 'AUTH_UNAVAILABLE':
    case 'SERVER_ERROR':
    case 'METHOD_NOT_ALLOWED':
      return { kind: 'unavailable' };
    default:
      return { kind: 'outcome-unknown' };
  }
}

async function readErrorBody(response: unknown): Promise<FunctionErrorBody | null> {
  try {
    const body: unknown = await (response as Response).json();
    return typeof body === 'object' && body !== null ? (body as FunctionErrorBody) : null;
  } catch {
    return null;
  }
}
