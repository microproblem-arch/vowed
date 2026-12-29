import { TestBed } from '@angular/core/testing';
import { FunctionsFetchError, FunctionsHttpError } from '@supabase/supabase-js';
import { vi } from 'vitest';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import { CUSTOMER_PAGE_SIZE, CustomerService } from './customer.service';

function customerRow(index: number) {
  return {
    user_id: `00000000-0000-4000-8000-${String(index).padStart(12, '0')}`,
    email: `couple${index}@example.test`,
    full_name: `Couple ${index}`,
    created_at: '2026-12-15T08:00:00Z',
    is_active: true,
    invitation_status: 'SENT',
    invitation_sent_at: '2026-12-15T08:00:00Z',
    activated_at: null,
    can_resend_invitation: true,
    resend_available_at: '2026-12-15T08:05:00Z',
    can_delete: true,
    self_registered: index === 1,
  };
}

function functionError(status: number, body: unknown): FunctionsHttpError {
  return new FunctionsHttpError(new Response(JSON.stringify(body), { status }));
}

describe('CustomerService', () => {
  const rpc = vi.fn();
  const invoke = vi.fn();
  let service: CustomerService;

  beforeEach(() => {
    rpc.mockReset();
    invoke.mockReset();
    TestBed.configureTestingModule({
      providers: [{ provide: SUPABASE_CLIENT, useValue: { rpc, functions: { invoke } } }],
    });
    service = TestBed.inject(CustomerService);
  });

  describe('listCustomers', () => {
    it('requests one extra row to detect a next page without a total count', async () => {
      const rows = Array.from({ length: CUSTOMER_PAGE_SIZE + 1 }, (_, index) => customerRow(index));
      rpc.mockResolvedValue({ data: rows, error: null, status: 200 });

      const result = await service.listCustomers(25);

      expect(rpc).toHaveBeenCalledWith('list_customers', {
        page_limit: CUSTOMER_PAGE_SIZE + 1,
        page_offset: 25,
      });
      expect(result).toEqual({
        ok: true,
        value: {
          customers: rows.slice(0, CUSTOMER_PAGE_SIZE).map((row) => ({
            userId: row.user_id,
            email: row.email,
            fullName: row.full_name,
            createdAt: row.created_at,
            isActive: true,
            invitationStatus: 'SENT',
            invitationSentAt: row.invitation_sent_at,
            activatedAt: null,
            canResendInvitation: true,
            resendAvailableAt: row.resend_available_at,
            canDelete: true,
            selfRegistered: row.self_registered,
          })),
          hasNextPage: true,
        },
      });
    });

    it('reports the last page when no extra row is returned', async () => {
      rpc.mockResolvedValue({ data: [customerRow(1)], error: null, status: 200 });

      const result = await service.listCustomers(0);

      expect(result.ok && result.value.hasNextPage).toBe(false);
    });

    it.each([
      [401, 'signed-out'],
      [403, 'forbidden'],
      [404, 'unavailable'],
      [0, 'unavailable'],
      [500, 'unavailable'],
    ] as const)('maps an HTTP %s failure to %s', async (status, kind) => {
      rpc.mockResolvedValue({ data: null, error: { code: 'fixture' }, status });

      await expect(service.listCustomers(0)).resolves.toEqual({ ok: false, error: { kind } });
    });
  });

  describe('getCustomer and updateCustomerName', () => {
    it('returns the single customer from the RPC result', async () => {
      rpc.mockResolvedValue({ data: [customerRow(7)], error: null, status: 200 });

      const result = await service.getCustomer(customerRow(7).user_id);

      expect(rpc).toHaveBeenCalledWith('get_customer', { customer_id: customerRow(7).user_id });
      expect(result.ok && result.value.fullName).toBe('Couple 7');
    });

    it.each([
      [404, 'not-found'],
      [400, 'not-found'],
      [403, 'forbidden'],
    ] as const)('maps a detail HTTP %s failure to %s', async (status, kind) => {
      rpc.mockResolvedValue({ data: null, error: { code: 'fixture' }, status });

      await expect(service.getCustomer('not-a-uuid')).resolves.toEqual({
        ok: false,
        error: { kind },
      });
    });

    it('sends only the customer ID and new name when updating', async () => {
      const updated = { ...customerRow(3), full_name: 'Renamed Couple' };
      rpc.mockResolvedValue({ data: [updated], error: null, status: 200 });

      const result = await service.updateCustomerName(updated.user_id, 'Renamed Couple');

      expect(rpc).toHaveBeenCalledWith('update_customer', {
        customer_id: updated.user_id,
        new_full_name: 'Renamed Couple',
      });
      expect(result.ok && result.value.fullName).toBe('Renamed Couple');
    });

    it('reports a rejected name as invalid input', async () => {
      rpc.mockResolvedValue({ data: null, error: { code: '22023' }, status: 400 });

      await expect(service.updateCustomerName(customerRow(3).user_id, 'x')).resolves.toEqual({
        ok: false,
        error: { kind: 'invalid-input' },
      });
    });
  });

  describe('account actions', () => {
    const id = customerRow(1).user_id;

    it('returns the outcome of a resent invitation', async () => {
      invoke.mockResolvedValue({ data: { invitation_status: 'FAILED' }, error: null });

      await expect(service.resendInvitation(id)).resolves.toEqual({ ok: true, value: 'FAILED' });
      expect(invoke).toHaveBeenCalledWith('resend-invitation', { body: { customer_id: id } });
    });

    it.each([
      [409, 'INVITATION_NOT_ALLOWED', 'resend-not-allowed'],
      [429, 'INVITATION_TOO_SOON', 'resend-too-soon'],
      [404, 'CUSTOMER_NOT_FOUND', 'not-found'],
      [403, 'FORBIDDEN', 'forbidden'],
      [504, undefined, 'resend-unknown'],
    ] as const)('maps a resend HTTP %s %s to %s', async (status, code, kind) => {
      invoke.mockResolvedValue({ data: null, error: functionError(status, { code }) });

      await expect(service.resendInvitation(id)).resolves.toEqual({ ok: false, error: { kind } });
    });

    it('returns the updated customer when the account is deactivated', async () => {
      rpc.mockResolvedValue({
        data: [{ ...customerRow(1), is_active: false }],
        error: null,
        status: 200,
      });

      const result = await service.setCustomerActive(id, false);

      expect(rpc).toHaveBeenCalledWith('set_customer_active', { customer_id: id, active: false });
      expect(result.ok && result.value.isActive).toBe(false);
    });

    it('explains that a customer with records cannot be deleted', async () => {
      rpc.mockResolvedValueOnce({ data: null, error: null, status: 204 }).mockResolvedValueOnce({
        data: null,
        error: { code: 'PT409' },
        status: 409,
      });

      await expect(service.deleteCustomer(id)).resolves.toEqual({ ok: true, value: undefined });
      await expect(service.deleteCustomer(id)).resolves.toEqual({
        ok: false,
        error: { kind: 'has-records' },
      });
    });
  });

  describe('createCustomer', () => {
    it.each(['SENT', 'FAILED', 'PENDING'] as const)(
      'returns the created customer with the %s invitation outcome',
      async (invitationStatus) => {
        invoke.mockResolvedValue({
          data: { ...customerRow(1), invitation_status: invitationStatus },
          error: null,
        });

        const result = await service.createCustomer({
          fullName: 'Couple 1',
          email: 'couple1@example.test',
        });

        expect(invoke).toHaveBeenCalledWith('create-customer', {
          body: { email: 'couple1@example.test', full_name: 'Couple 1' },
        });
        expect(result.ok && result.value.invitationStatus).toBe(invitationStatus);
        expect(result.ok && result.value.userId).toBe(customerRow(1).user_id);
      },
    );

    it.each([
      [400, 'INVALID_CUSTOMER', 'invalid-input'],
      [401, 'UNAUTHENTICATED', 'signed-out'],
      [403, 'FORBIDDEN', 'forbidden'],
      [409, 'EMAIL_EXISTS', 'email-exists'],
      [502, 'PROFILE_CREATE_FAILED', 'creation-failed'],
      [502, 'AUTH_UNAVAILABLE', 'unavailable'],
      [500, 'UNEXPECTED_CODE', 'outcome-unknown'],
    ] as const)('maps HTTP %s %s to %s', async (status, code, kind) => {
      invoke.mockResolvedValue({ data: null, error: functionError(status, { code, message: '' }) });

      await expect(
        service.createCustomer({ fullName: 'Couple', email: 'couple@example.test' }),
      ).resolves.toEqual({ ok: false, error: { kind } });
    });

    it('keeps the request ID when provisioning needs operator review', async () => {
      invoke.mockResolvedValue({
        data: null,
        error: functionError(500, {
          code: 'PROVISIONING_REVIEW_REQUIRED',
          message: 'Review required.',
          request_id: 'request-fixture',
        }),
      });

      await expect(
        service.createCustomer({ fullName: 'Couple', email: 'couple@example.test' }),
      ).resolves.toEqual({
        ok: false,
        error: { kind: 'review-required', requestId: 'request-fixture' },
      });
    });

    it('treats a missing function response as an unknown outcome', async () => {
      invoke.mockResolvedValue({ data: null, error: new FunctionsFetchError('network down') });

      await expect(
        service.createCustomer({ fullName: 'Couple', email: 'couple@example.test' }),
      ).resolves.toEqual({ ok: false, error: { kind: 'outcome-unknown' } });
    });

    it('treats an unreadable error body as an unknown outcome', async () => {
      invoke.mockResolvedValue({
        data: null,
        error: new FunctionsHttpError(
          new Response('<html>Gateway timeout</html>', { status: 504 }),
        ),
      });

      await expect(
        service.createCustomer({ fullName: 'Couple', email: 'couple@example.test' }),
      ).resolves.toEqual({ ok: false, error: { kind: 'outcome-unknown' } });
    });
  });
});
