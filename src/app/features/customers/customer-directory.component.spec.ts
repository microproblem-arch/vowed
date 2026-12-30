import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { RouterTestingHarness } from '@angular/router/testing';
import { vi } from 'vitest';
import { CustomerDirectoryComponent } from './customer-directory.component';
import {
  CUSTOMER_PAGE_SIZE,
  CustomerService,
  type CreatedCustomer,
  type Customer,
  type CustomerPage,
  type CustomerResult,
} from './customer.service';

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

function page(customers: Customer[], hasNextPage = false): CustomerResult<CustomerPage> {
  return { ok: true, value: { customers, hasNextPage } };
}

function created(invitationStatus: CreatedCustomer['invitationStatus']) {
  return {
    ok: true as const,
    value: {
      userId: 'new-id',
      fullName: 'Nur & Adam',
      email: 'nur@example.test',
      invitationStatus,
    },
  };
}

describe('CustomerDirectoryComponent', () => {
  const listCustomers = vi.fn<(offset: number) => Promise<CustomerResult<CustomerPage>>>();
  const createCustomer = vi.fn();

  beforeEach(() => {
    listCustomers.mockReset();
    createCustomer.mockReset();
    TestBed.configureTestingModule({
      providers: [
        provideRouter([{ path: 'admin/customers', component: CustomerDirectoryComponent }]),
        { provide: CustomerService, useValue: { listCustomers, createCustomer } },
      ],
    });
  });

  async function open(): Promise<{ harness: RouterTestingHarness; view: HTMLElement }> {
    const harness = await RouterTestingHarness.create('/admin/customers');
    await harness.fixture.whenStable();
    return { harness, view: harness.routeNativeElement as HTMLElement };
  }

  function button(view: HTMLElement, label: string): HTMLButtonElement {
    const match = Array.from(view.querySelectorAll('button')).find(
      (candidate) => candidate.textContent?.trim() === label,
    );
    if (!match) {
      throw new Error(`No button labelled ${label}`);
    }
    return match;
  }

  async function fillAndSubmit(
    harness: RouterTestingHarness,
    view: HTMLElement,
    values: { name: string; email: string },
  ): Promise<void> {
    button(view, 'Create customer').click();
    await harness.fixture.whenStable();
    const name = view.querySelector<HTMLInputElement>('#customer-full-name')!;
    const email = view.querySelector<HTMLInputElement>('#customer-email')!;
    name.value = values.name;
    name.dispatchEvent(new Event('input'));
    email.value = values.email;
    email.dispatchEvent(new Event('input'));
    view.querySelector('form')!.dispatchEvent(new Event('submit'));
    await harness.fixture.whenStable();
  }

  it('lists customers with their email, creation date and actions', async () => {
    listCustomers.mockResolvedValue(page([customer]));
    const { view } = await open();

    expect(listCustomers).toHaveBeenCalledWith(0);
    const row = view.querySelector('tbody tr')!;
    expect(row.textContent).toContain('Aina & Hakim');
    expect(row.textContent).toContain('aina@example.test');
    expect(row.querySelector('time')?.textContent?.trim()).toBe('15 Dec 2026');
    expect(row.querySelector(`a[href="/admin/customers/${customer.userId}"]`)).toBeTruthy();
    expect(
      row.querySelector(`a[href="/admin/customers/${customer.userId}?edit=name"]`),
    ).toBeTruthy();
  });

  it.each([
    [{ invitationStatus: 'FAILED' }, 'Invitation failed'],
    [{ invitationStatus: 'SENT' }, 'Invitation sent'],
    [{ invitationStatus: 'ACTIVATED', isActive: false }, 'Deactivated'],
    [{ selfRegistered: true, invitationSentAt: null }, 'Registered on the website'],
    [{ selfRegistered: true, isActive: false }, 'Deactivated'],
  ] as const)('shows the status of each customer', async (changes, label) => {
    listCustomers.mockResolvedValue(page([{ ...customer, ...changes }]));
    const { view } = await open();

    expect(view.querySelector('app-status-chip')?.textContent).toContain(label);
  });

  it('shows an empty state when there are no customers', async () => {
    listCustomers.mockResolvedValue(page([]));
    const { view } = await open();

    expect(view.textContent).toContain('No customers yet');
    expect(view.querySelector('table')).toBeNull();
  });

  it('shows the failure and retries the same page', async () => {
    listCustomers
      .mockResolvedValueOnce({ ok: false, error: { kind: 'unavailable' } })
      .mockResolvedValueOnce(page([customer]));
    const { harness, view } = await open();

    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'Customer records are unavailable',
    );
    button(view, 'Try again').click();
    await harness.fixture.whenStable();

    expect(listCustomers).toHaveBeenLastCalledWith(0);
    expect(view.querySelector('tbody')?.textContent).toContain('Aina & Hakim');
  });

  it('offers login instead of retry when the session has ended', async () => {
    listCustomers.mockResolvedValue({ ok: false, error: { kind: 'signed-out' } });
    const { view } = await open();

    expect(view.querySelector('[role="alert"] a[href="/login"]')).toBeTruthy();
    expect(view.textContent).not.toContain('Try again');
  });

  it('pages forward and back using offsets and the next-page flag', async () => {
    listCustomers
      .mockResolvedValueOnce(page([customer], true))
      .mockResolvedValueOnce(page([{ ...customer, userId: 'second-page' }], false))
      .mockResolvedValueOnce(page([customer], true));
    const { harness, view } = await open();

    expect(button(view, 'Previous').disabled).toBe(true);
    button(view, 'Next').click();
    await harness.fixture.whenStable();

    expect(listCustomers).toHaveBeenLastCalledWith(CUSTOMER_PAGE_SIZE);
    expect(view.querySelector('.pagination')?.textContent).toContain('Page 2');
    expect(button(view, 'Next').disabled).toBe(true);

    button(view, 'Previous').click();
    await harness.fixture.whenStable();
    expect(listCustomers).toHaveBeenLastCalledWith(0);
  });

  it('creates a customer, reports the accepted invitation and reloads the first page', async () => {
    listCustomers.mockResolvedValue(page([customer]));
    createCustomer.mockResolvedValue(created('SENT'));
    const { harness, view } = await open();

    await fillAndSubmit(harness, view, { name: '  Nur & Adam ', email: ' NUR@Example.test ' });

    expect(createCustomer).toHaveBeenCalledWith({
      fullName: 'Nur & Adam',
      email: 'nur@example.test',
    });
    const outcome = view.querySelector('[role="status"]')!;
    expect(outcome.textContent).toContain('Customer created');
    expect(outcome.textContent).toContain('invitation was requested');
    expect(view.querySelector('#customer-full-name')).toBeNull();
    expect(listCustomers).toHaveBeenCalledTimes(2);
  });

  it.each(['PENDING', 'FAILED'] as const)(
    'reports a %s invitation for follow-up',
    async (status) => {
      listCustomers.mockResolvedValue(page([customer]));
      createCustomer.mockResolvedValue(created(status));
      const { harness, view } = await open();

      await fillAndSubmit(harness, view, { name: 'Nur & Adam', email: 'nur@example.test' });

      const outcome = view.querySelector('[role="status"]')!;
      expect(outcome.textContent).toContain('Invitation needs follow-up');
      expect(outcome.textContent).toContain('was saved');
      expect(outcome.textContent).toContain('Do not create this customer again');
      expect(view.querySelector('[role="alert"]')).toBeNull();
    },
  );

  it('keeps the form open and explains a duplicate email', async () => {
    listCustomers.mockResolvedValue(page([customer]));
    createCustomer.mockResolvedValue({ ok: false, error: { kind: 'email-exists' } });
    const { harness, view } = await open();

    await fillAndSubmit(harness, view, { name: 'Nur & Adam', email: 'aina@example.test' });

    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'ask them to log in with a code on the website',
    );
    expect(view.querySelector<HTMLInputElement>('#customer-email')?.value).toBe(
      'aina@example.test',
    );
    expect(listCustomers).toHaveBeenCalledTimes(1);
  });

  it('shows the request ID and does not retry when provisioning needs review', async () => {
    listCustomers.mockResolvedValue(page([customer]));
    createCustomer.mockResolvedValue({
      ok: false,
      error: { kind: 'review-required', requestId: 'request-fixture' },
    });
    const { harness, view } = await open();

    await fillAndSubmit(harness, view, { name: 'Nur & Adam', email: 'nur@example.test' });

    const alert = view.querySelector('[role="alert"]')!;
    expect(alert.textContent).toContain('An operator must review this request');
    expect(alert.querySelector('code')?.textContent).toBe('request-fixture');
    expect(createCustomer).toHaveBeenCalledTimes(1);
  });

  it('explains access denial from the create endpoint', async () => {
    listCustomers.mockResolvedValue(page([customer]));
    createCustomer.mockResolvedValue({ ok: false, error: { kind: 'forbidden' } });
    const { harness, view } = await open();

    await fillAndSubmit(harness, view, { name: 'Nur & Adam', email: 'nur@example.test' });

    expect(view.querySelector('[role="alert"]')?.textContent).toContain(
      'does not have administrator access',
    );
  });

  it('blocks invalid input before calling the backend', async () => {
    listCustomers.mockResolvedValue(page([customer]));
    const { harness, view } = await open();

    await fillAndSubmit(harness, view, { name: '   ', email: 'not-an-email' });

    expect(createCustomer).not.toHaveBeenCalled();
    expect(view.querySelector('#customer-full-name-error')?.textContent).toContain(
      'Enter the customer’s full name',
    );
    expect(view.querySelector('#customer-email-error')?.textContent).toContain('name@example.com');
    expect(view.querySelector('#customer-email')?.getAttribute('aria-invalid')).toBe('true');
  });

  it('sends a single request when the form is submitted twice during creation', async () => {
    listCustomers.mockResolvedValue(page([customer]));
    let finish!: (value: ReturnType<typeof created>) => void;
    createCustomer.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const { harness, view } = await open();

    await fillAndSubmit(harness, view, { name: 'Nur & Adam', email: 'nur@example.test' });
    view.querySelector('form')!.dispatchEvent(new Event('submit'));
    harness.fixture.detectChanges();

    expect(createCustomer).toHaveBeenCalledTimes(1);
    expect(view.querySelector('button[type="submit"]')?.textContent?.trim()).toBe(
      'Creating customer…',
    );
    finish(created('SENT'));
    await harness.fixture.whenStable();
  });
});
