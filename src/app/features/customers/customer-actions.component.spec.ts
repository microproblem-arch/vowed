import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { vi } from 'vitest';
import { CustomerActionsComponent } from './customer-actions.component';
import { CustomerService, type Customer } from './customer.service';

const invited: Customer = {
  userId: '00000000-0000-4000-8000-000000000001',
  email: 'aina@example.test',
  fullName: 'Aina & Hakim',
  createdAt: '2026-12-15T08:00:00Z',
  isActive: true,
  invitationStatus: 'FAILED',
  invitationSentAt: null,
  activatedAt: null,
  canResendInvitation: true,
  resendAvailableAt: '2026-01-01T00:00:00Z',
  canDelete: true,
  selfRegistered: false,
};

describe('CustomerActionsComponent', () => {
  const service = {
    getCustomer: vi.fn(),
    resendInvitation: vi.fn(),
    setCustomerActive: vi.fn(),
    deleteCustomer: vi.fn(),
  };

  beforeEach(() => {
    Object.values(service).forEach((mock) => mock.mockReset());
    TestBed.configureTestingModule({
      providers: [provideRouter([]), { provide: CustomerService, useValue: service }],
    });
  });

  async function show(customer: Customer) {
    const fixture = TestBed.createComponent(CustomerActionsComponent);
    fixture.componentRef.setInput('customer', customer);
    const changed = vi.fn();
    const deleted = vi.fn();
    fixture.componentInstance.changed.subscribe(changed);
    fixture.componentInstance.deleted.subscribe(deleted);
    await fixture.whenStable();
    const view = fixture.nativeElement as HTMLElement;
    const labels = () =>
      [...view.querySelectorAll('button')].map((button) => button.textContent?.trim());
    async function press(label: string) {
      [...view.querySelectorAll('button')]
        .find((button) => button.textContent?.trim() === label)!
        .click();
      await fixture.whenStable();
    }
    return { view, labels, press, changed, deleted };
  }

  it('shows only the actions that the customer is eligible for', async () => {
    const all = await show(invited);
    expect(all.labels()).toEqual(['Resend invitation', 'Deactivate', 'Delete customer']);

    const established = await show({ ...invited, canResendInvitation: false, canDelete: false });
    expect(established.labels()).toEqual(['Deactivate']);
    expect(established.view.textContent).toContain('has events or booking requests');

    const inactive = await show({ ...invited, isActive: false, canResendInvitation: false });
    expect(inactive.labels()).toEqual(['Reactivate', 'Delete customer']);
  });

  it('offers the next invitation once the waiting time is over', async () => {
    const resendAvailableAt = new Date(Date.now() + 300).toISOString();
    const { view, labels } = await show({ ...invited, resendAvailableAt });

    expect(labels()).not.toContain('Resend invitation');
    expect(view.textContent).toContain('You can send another invitation from');
    await vi.waitFor(() => expect(labels()).toContain('Resend invitation'));
  });

  it('reloads the customer after an invitation that fails again', async () => {
    service.resendInvitation.mockResolvedValue({ ok: true, value: 'FAILED' });
    service.getCustomer.mockResolvedValue({ ok: true, value: invited });
    const { view, press, changed } = await show(invited);

    await press('Resend invitation');

    expect(changed).toHaveBeenCalledWith(invited);
    expect(view.querySelector('[role="status"]')?.textContent).toContain('Invitation failed');
  });

  it('deactivates and deletes only after confirmation', async () => {
    service.setCustomerActive.mockResolvedValue({ ok: true, value: invited });
    service.deleteCustomer.mockResolvedValue({ ok: false, error: { kind: 'has-records' } });
    const { view, press, changed, deleted } = await show(invited);

    await press('Deactivate');
    await press('Cancel');
    expect(service.setCustomerActive).not.toHaveBeenCalled();
    await press('Deactivate');
    await press('Deactivate account');
    expect(service.setCustomerActive).toHaveBeenCalledWith(invited.userId, false);
    expect(changed).toHaveBeenCalledTimes(1);

    await press('Delete customer');
    expect(service.deleteCustomer).not.toHaveBeenCalled();
    await press('Delete permanently');
    expect(deleted).not.toHaveBeenCalled();
    expect(view.querySelector('[role="alert"]')?.textContent).toContain('Deactivate it instead');
  });
});
