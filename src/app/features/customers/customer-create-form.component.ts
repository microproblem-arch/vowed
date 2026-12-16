import {
  Component,
  ElementRef,
  afterNextRender,
  inject,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { FormControl, FormGroup, ReactiveFormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { CUSTOMER_ERROR_MESSAGES } from './customer-feedback';
import {
  customerEmailMessage,
  customerEmailValidator,
  customerNameMessage,
  customerNameValidator,
} from './customer-validation';
import { CustomerService, type CreatedCustomer, type CustomerError } from './customer.service';

@Component({
  selector: 'app-customer-create-form',
  imports: [ReactiveFormsModule, RouterLink],
  templateUrl: './customer-create-form.component.html',
  styleUrl: './customer-create-form.component.scss',
})
export class CustomerCreateFormComponent {
  private readonly customers = inject(CustomerService);
  private readonly nameInput = viewChild.required<ElementRef<HTMLInputElement>>('nameInput');

  readonly created = output<CreatedCustomer>();
  readonly cancelled = output<void>();

  protected readonly form = new FormGroup({
    fullName: new FormControl('', { nonNullable: true, validators: customerNameValidator }),
    email: new FormControl('', { nonNullable: true, validators: customerEmailValidator }),
  });
  protected readonly submitting = signal(false);
  protected readonly error = signal<CustomerError | null>(null);
  protected readonly errorMessages = CUSTOMER_ERROR_MESSAGES;

  constructor() {
    afterNextRender(() => this.nameInput().nativeElement.focus());
  }

  protected nameError(): string {
    const control = this.form.controls.fullName;
    return control.touched ? customerNameMessage(control.errors) : '';
  }

  protected emailError(): string {
    const control = this.form.controls.email;
    return control.touched ? customerEmailMessage(control.errors) : '';
  }

  protected async submit(): Promise<void> {
    if (this.submitting()) {
      return;
    }
    if (this.form.invalid) {
      this.form.markAllAsTouched();
      return;
    }

    this.submitting.set(true);
    this.error.set(null);
    const { fullName, email } = this.form.getRawValue();

    try {
      const result = await this.customers.createCustomer({
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
      });
      if (result.ok) {
        this.form.reset();
        this.created.emit(result.value);
      } else {
        this.error.set(result.error);
      }
    } finally {
      this.submitting.set(false);
    }
  }
}
