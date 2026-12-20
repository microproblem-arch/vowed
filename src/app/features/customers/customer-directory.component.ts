import {
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { RouterLink } from '@angular/router';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { CustomerCreateFormComponent } from './customer-create-form.component';
import { CUSTOMER_ERROR_MESSAGES, INVITATION_HELP, customerStatus } from './customer-feedback';
import {
  CUSTOMER_PAGE_SIZE,
  CustomerService,
  type CreatedCustomer,
  type CustomerError,
  type CustomerPage,
} from './customer.service';

type DirectoryState =
  | { status: 'loading' }
  | { status: 'loaded'; page: CustomerPage }
  | { status: 'error'; error: CustomerError };

@Component({
  imports: [CustomerCreateFormComponent, DatePipe, RouterLink, StatusChipComponent],
  templateUrl: './customer-directory.component.html',
  styleUrl: './customer-directory.component.scss',
})
export class CustomerDirectoryComponent {
  private readonly customers = inject(CustomerService);
  private readonly injector = inject(Injector);
  private readonly outcomeNotice = viewChild<ElementRef<HTMLElement>>('outcomeNotice');
  private latestRequest = 0;

  protected readonly pageIndex = signal(0);
  protected readonly state = signal<DirectoryState>({ status: 'loading' });
  protected readonly creating = signal(false);
  protected readonly creationOutcome = signal<CreatedCustomer | null>(null);
  protected readonly errorMessages = CUSTOMER_ERROR_MESSAGES;
  protected readonly invitationHelp = INVITATION_HELP;
  protected readonly customerStatus = customerStatus;

  constructor() {
    void this.loadPage(0);
  }

  protected async loadPage(pageIndex: number): Promise<void> {
    const request = ++this.latestRequest;
    this.pageIndex.set(pageIndex);
    this.state.set({ status: 'loading' });

    const result = await this.customers.listCustomers(pageIndex * CUSTOMER_PAGE_SIZE);
    if (request !== this.latestRequest) {
      return; // A newer page request replaced this one.
    }
    this.state.set(
      result.ok
        ? { status: 'loaded', page: result.value }
        : { status: 'error', error: result.error },
    );
  }

  protected openCreateForm(): void {
    this.creationOutcome.set(null);
    this.creating.set(true);
  }

  protected onCustomerCreated(created: CreatedCustomer): void {
    this.creating.set(false);
    this.creationOutcome.set(created);
    // New customers are listed first, so return to the first page to show them.
    void this.loadPage(0);
    afterNextRender(() => this.outcomeNotice()?.nativeElement.focus(), {
      injector: this.injector,
    });
  }
}
