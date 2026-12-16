import { Injectable, inject } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';

export const CUSTOMER_PAGE_SIZE = 25;

export interface Customer {
  userId: string;
  email: string;
  fullName: string;
  createdAt: string;
}

export interface CustomerPage {
  customers: Customer[];
  hasNextPage: boolean;
}

export type InvitationStatus = 'invited' | 'pending';

export interface CreatedCustomer {
  customer: Customer;
  invitationStatus: InvitationStatus;
}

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
}

interface CreateCustomerResponse extends CustomerRow {
  invitation_status: string;
}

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
          customer: toCustomer(data),
          // Anything other than a confirmed invitation needs follow-up.
          invitationStatus: data.invitation_status === 'invited' ? 'invited' : 'pending',
        },
      };
    } catch {
      return { ok: false, error: { kind: 'outcome-unknown' } };
    }
  }
}

function toCustomer(row: CustomerRow): Customer {
  return {
    userId: row.user_id,
    email: row.email,
    fullName: row.full_name,
    createdAt: row.created_at,
  };
}

function singleCustomer(data: unknown): CustomerResult<Customer> {
  const [row] = data as CustomerRow[];
  return row ? { ok: true, value: toCustomer(row) } : { ok: false, error: { kind: 'not-found' } };
}

/**
 * PostgREST reports a session without access as 401 (anonymous) or 403 (signed in), and the
 * customer RPCs raise 400 for invalid input and 404 for a missing customer.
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
    default:
      return { kind: 'unavailable' };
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
