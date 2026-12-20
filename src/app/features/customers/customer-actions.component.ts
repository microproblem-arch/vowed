import { Component, computed, effect, inject, input, output, signal } from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { CUSTOMER_ERROR_MESSAGES, INVITATION_HELP, INVITATION_LABELS } from './customer-feedback';
import { CustomerService, type Customer, type CustomerError } from './customer.service';

type Action = 'resend' | 'deactivate' | 'reactivate' | 'delete';

/** Account actions on the customer detail page. Only the actions the backend allows are shown. */
@Component({
  selector: 'app-customer-actions',
  imports: [DatePipe, RouterLink],
  templateUrl: './customer-actions.component.html',
  styleUrl: './customer-actions.component.scss',
})
export class CustomerActionsComponent {
  private readonly customers = inject(CustomerService);

  readonly customer = input.required<Customer>();
  readonly changed = output<Customer>();
  readonly deleted = output<void>();

  protected readonly running = signal<Action | null>(null);
  /** The action waiting for the Admin's confirmation. */
  protected readonly confirming = signal<'deactivate' | 'delete' | null>(null);
  protected readonly error = signal<CustomerError | null>(null);
  protected readonly notice = signal('');
  protected readonly errorMessages = CUSTOMER_ERROR_MESSAGES;
  /** When the next invitation may be sent, if that is still in the future. */
  private readonly now = signal(Date.now());
  protected readonly waitUntil = computed(() => {
    const { canResendInvitation, resendAvailableAt } = this.customer();
    return canResendInvitation && resendAvailableAt && Date.parse(resendAvailableAt) > this.now()
      ? resendAvailableAt
      : null;
  });

  constructor() {
    // Shows the Resend button once the waiting time is over.
    effect((onCleanup) => {
      const until = this.waitUntil();
      if (until) {
        const end = Date.parse(until);
        const timer = setTimeout(() => this.now.set(end), end - Date.now());
        onCleanup(() => clearTimeout(timer));
      }
    });
  }

  protected ask(action: 'deactivate' | 'delete'): void {
    this.clearMessages();
    this.confirming.set(action);
  }

  protected async resend(): Promise<void> {
    const { userId } = this.customer();
    await this.run('resend', async () => {
      const sent = await this.customers.resendInvitation(userId);
      // The status and the waiting time change even when the email fails.
      const reloaded = await this.customers.getCustomer(userId);
      if (reloaded.ok) {
        this.changed.emit(reloaded.value);
      }
      if (sent.ok) {
        this.notice.set(`${INVITATION_LABELS[sent.value]}. ${INVITATION_HELP[sent.value]}`);
      }
      return sent;
    });
  }

  protected async setActive(active: boolean): Promise<void> {
    await this.run(active ? 'reactivate' : 'deactivate', async () => {
      const result = await this.customers.setCustomerActive(this.customer().userId, active);
      if (result.ok) {
        this.changed.emit(result.value);
        this.notice.set(
          active
            ? 'Account reactivated. The customer can log in again.'
            : 'Account deactivated. The customer is logged out and cannot log in.',
        );
      }
      return result;
    });
  }

  protected async delete(): Promise<void> {
    await this.run('delete', async () => {
      const result = await this.customers.deleteCustomer(this.customer().userId);
      if (result.ok) {
        this.deleted.emit();
      }
      return result;
    });
  }

  private async run(
    action: Action,
    work: () => Promise<{ ok: true } | { ok: false; error: CustomerError }>,
  ): Promise<void> {
    if (this.running()) {
      return;
    }
    this.clearMessages();
    this.running.set(action);
    try {
      const result = await work();
      if (!result.ok) {
        this.error.set(result.error);
      }
    } finally {
      this.running.set(null);
      this.confirming.set(null);
    }
  }

  private clearMessages(): void {
    this.error.set(null);
    this.notice.set('');
  }
}
