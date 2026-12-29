import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { CustomerDetailComponent } from './customer-detail.component';
import { CustomerService, type Customer, type CustomerResult } from './customer.service';

const customer: Customer = {
  userId: '00000000-0000-4000-8000-000000000001',
  email: 'aina@example.test',
  fullName: 'Aina & Hakim',
  createdAt: '2026-12-15T08:00:00Z',
  isActive: true,
  invitationStatus: 'ACTIVATED',
  invitationSentAt: '2026-12-15T08:00:00Z',
  activatedAt: '2026-12-15T09:00:00Z',
  canResendInvitation: false,
  resendAvailableAt: null,
  canDelete: true,
  selfRegistered: false,
};

describe('CustomerDetailComponent', () => {
  const getCustomer = vi.fn<(id: string) => Promise<CustomerResult<Customer>>>();
  const updateCustomerName =
    vi.fn<(id: string, name: string) => Promise<CustomerResult<Customer>>>();

  const deleteCustomer = vi.fn<(id: string) => Promise<CustomerResult<void>>>();

  beforeEach(() => {
    deleteCustomer.mockReset();
    getCustomer.mockReset();
    updateCustomerName.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([
          { path: 'admin/customers/:customerId', component: CustomerDetailComponent },
        ]),
        { provide: CustomerService, useValue: { getCustomer, updateCustomerName, deleteCustomer } },
      ],
    });
  });

  async function open(url: string) {
    const harness = await RouterTestingHarness.create(url);
    await harness.fixture.whenStable();
    return { harness, view: harness.routeNativeElement as HTMLElement };
  }

  async function submitName(harness: RouterTestingHarness, view: HTMLElement, name: string) {
    const input = view.querySelector<HTMLInputElement>('#customer-edit-name')!;
    input.value = name;
    input.dispatchEvent(new Event('input'));
    view.querySelector('form')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  }

  it('shows the customer fields returned by the API', async () => {
    getCustomer.mockResolvedValue({ ok: true, value: customer });
    const { view } = await open(`/admin/customers/${customer.userId}`);

    expect(getCustomer).toHaveBeenCalledWith(customer.userId);
    expect(view.querySelector('h1')?.textContent).toBe('Aina & Hakim');
    expect(view.querySelector('dl')?.textContent).toContain('aina@example.test');
    expect(view.querySelector('dl code')?.textContent).toBe(customer.userId);
    expect(view.querySelector('form')).toBeNull();
  });

  it('explains a missing customer without offering a retry', async () => {
    getCustomer.mockResolvedValue({ ok: false, error: { kind: 'not-found' } });
    const { view } = await open('/admin/customers/missing');

    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'This customer could not be found',
    );
    expect(view.textContent).not.toContain('Try again');
  });

  it('updates the name and shows the saved value', async () => {
    getCustomer.mockResolvedValue({ ok: true, value: customer });
    updateCustomerName.mockResolvedValue({
      ok: true,
      value: { ...customer, fullName: 'Aina & Hakim Rahman' },
    });
    const { harness, view } = await open(`/admin/customers/${customer.userId}?edit=name`);

    expect(view.querySelector<HTMLInputElement>('#customer-edit-name')?.value).toBe('Aina & Hakim');
    await submitName(harness, view, ' Aina & Hakim Rahman ');

    expect(updateCustomerName).toHaveBeenCalledWith(customer.userId, 'Aina & Hakim Rahman');
    expect(view.querySelector('h1')?.textContent).toBe('Aina & Hakim Rahman');
    expect(view.querySelector('[role="status"]')?.textContent).toContain('Name updated');
    expect(view.querySelector('dl')?.textContent).toContain('aina@example.test');
    expect(view.querySelector('form')).toBeNull();
  });

  it('keeps the edit form open when the update fails', async () => {
    getCustomer.mockResolvedValue({ ok: true, value: customer });
    updateCustomerName.mockResolvedValue({ ok: false, error: { kind: 'forbidden' } });
    const { harness, view } = await open(`/admin/customers/${customer.userId}?edit=name`);

    await submitName(harness, view, 'New Name');

    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'does not have administrator access',
    );
    expect(view.querySelector('h1')?.textContent).toBe('Aina & Hakim');
    expect(view.querySelector<HTMLInputElement>('#customer-edit-name')?.value).toBe('New Name');
  });

  it('rejects a blank name without calling the backend', async () => {
    getCustomer.mockResolvedValue({ ok: true, value: customer });
    const { harness, view } = await open(`/admin/customers/${customer.userId}?edit=name`);

    await submitName(harness, view, '   ');

    expect(updateCustomerName).not.toHaveBeenCalled();
    expect(view.querySelector('#customer-edit-name-error')?.textContent).toContain(
      'Enter the customer’s full name',
    );
  });

  it('says when a customer registered without an invitation', async () => {
    getCustomer.mockResolvedValue({
      ok: true,
      value: { ...customer, selfRegistered: true, invitationSentAt: null },
    });
    const { view } = await open(`/admin/customers/${customer.userId}`);

    expect(view.querySelector('app-status-chip')?.textContent).toContain(
      'Registered on the website',
    );
    expect(view.querySelector('.status-help')?.textContent).toContain('without an invitation');
  });

  it('shows the saved status, and confirms a deletion', async () => {
    getCustomer.mockResolvedValue({ ok: true, value: customer });
    deleteCustomer.mockResolvedValue({ ok: true, value: undefined });
    const { harness, view } = await open(`/admin/customers/${customer.userId}`);
    expect(view.querySelector('app-status-chip')?.textContent).toContain('Activated');

    for (const label of ['Delete customer', 'Delete permanently']) {
      [...view.querySelectorAll('button')]
        .find((button) => button.textContent?.trim() === label)!
        .click();
      await harness.fixture.whenStable();
    }

    expect(deleteCustomer).toHaveBeenCalledWith(customer.userId);
    expect(view.querySelector('h1')?.textContent).toBe('Customer deleted');
    expect(view.querySelector('app-customer-actions')).toBeNull();
  });

  it('offers login when the session has ended', async () => {
    getCustomer.mockResolvedValue({ ok: false, error: { kind: 'signed-out' } });
    const { view } = await open(`/admin/customers/${customer.userId}`);

    expect(view.querySelector('[role="alert"] a[href="/login"]')).toBeTruthy();
  });
});
