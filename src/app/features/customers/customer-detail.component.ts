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
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { CustomerActionsComponent } from './customer-actions.component';
import { CUSTOMER_ERROR_MESSAGES, customerStatus, customerStatusHelp } from './customer-feedback';
import { customerNameMessage, customerNameValidator } from './customer-validation';
import { CustomerService, type Customer, type CustomerError } from './customer.service';

type DetailState =
  | { status: 'loading' }
  | { status: 'loaded'; customer: Customer }
  | { status: 'deleted'; fullName: string }
  | { status: 'error'; error: CustomerError };

@Component({
  imports: [
    CustomerActionsComponent,
    DatePipe,
    ReactiveFormsModule,
    RouterLink,
    StatusChipComponent,
  ],
  templateUrl: './customer-detail.component.html',
  styleUrl: './customer-detail.component.scss',
})
export class CustomerDetailComponent {
  private readonly customers = inject(CustomerService);
  private readonly injector = inject(Injector);
  private readonly route = inject(ActivatedRoute).snapshot;
  private readonly customerId = this.route.paramMap.get('customerId') ?? '';
  private readonly nameInput = viewChild<ElementRef<HTMLInputElement>>('nameInput');

  protected readonly state = signal<DetailState>({ status: 'loading' });
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<CustomerError | null>(null);
  protected readonly saved = signal(false);
  protected readonly nameControl = new FormControl('', {
    nonNullable: true,
    validators: customerNameValidator,
  });
  protected readonly errorMessages = CUSTOMER_ERROR_MESSAGES;
  protected readonly customerStatus = customerStatus;
  protected readonly customerStatusHelp = customerStatusHelp;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.customers.getCustomer(this.customerId);
    if (!result.ok) {
      this.state.set({ status: 'error', error: result.error });
      return;
    }

    this.state.set({ status: 'loaded', customer: result.value });
    if (this.route.queryParamMap.get('edit') === 'name') {
      this.startEditing(result.value);
    }
  }

  protected startEditing(customer: Customer): void {
    this.nameControl.reset(customer.fullName);
    this.saveError.set(null);
    this.saved.set(false);
    this.editing.set(true);
    afterNextRender(() => this.nameInput()?.nativeElement.focus(), { injector: this.injector });
  }

  protected cancelEditing(): void {
    this.editing.set(false);
    this.saveError.set(null);
  }

  protected nameError(): string {
    return this.nameControl.touched ? customerNameMessage(this.nameControl.errors) : '';
  }

  protected async saveName(event: SubmitEvent, customer: Customer): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    if (this.nameControl.invalid) {
      this.nameControl.markAsTouched();
      return;
    }

    const fullName = this.nameControl.value.trim();
    if (fullName === customer.fullName) {
      this.editing.set(false);
      return;
    }

    this.saving.set(true);
    this.saveError.set(null);
    try {
      const result = await this.customers.updateCustomerName(customer.userId, fullName);
      if (result.ok) {
        this.state.set({ status: 'loaded', customer: result.value });
        this.editing.set(false);
        this.saved.set(true);
      } else {
        this.saveError.set(result.error);
      }
    } finally {
      this.saving.set(false);
    }
  }
}
