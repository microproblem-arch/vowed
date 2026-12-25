import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { todayInMalaysia } from '../../core/business-date';
import { type PaymentDraft, referenceProblems } from '../bookings/booking-validation';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { EventService, type EventPurchase } from './event.service';
import { EventFormComponent, type EventChange } from './event-form.component';
import { ReasonFieldComponent } from './reason-field.component';

/** Corrects the reference or date of a payment. The amount cannot change. */
@Component({
  selector: 'app-event-payment-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EventFormComponent, FormsModule, ReasonFieldComponent],
  template: `
    @let values = draft();
    @let issues = shownProblems();
    <app-event-form
      title="Correct payment details"
      submitLabel="Save payment details"
      [saving]="saving()"
      (submitted)="submit()"
      (closed)="closed.emit()"
    >
      <span class="muted small">
        For a typing mistake. The amount stays as it was agreed and paid.
      </span>
      <div class="two">
        <label class="vw-field">
          Payment reference
          <input
            class="vw-input"
            name="reference"
            autocomplete="off"
            [attr.aria-invalid]="issues.reference ? true : null"
            [ngModel]="values.reference"
            (ngModelChange)="change({ reference: $event })"
          />
          @if (issues.reference) {
            <span class="problem">{{ issues.reference }}</span>
          }
        </label>
        <label class="vw-field">
          Payment date
          <input
            class="vw-input"
            type="date"
            name="paidOn"
            [max]="today"
            [attr.aria-invalid]="issues.paidOn ? true : null"
            [ngModel]="values.paidOn"
            (ngModelChange)="change({ paidOn: $event })"
          />
          @if (issues.paidOn) {
            <span class="problem">{{ issues.paidOn }}</span>
          }
        </label>
      </div>
      <app-reason-field [(reason)]="reason" [missing]="reasonMissing()" />
    </app-event-form>
  `,
  styles: ADMIN_PAGE_STYLES,
})
export class EventPaymentFormComponent {
  private readonly events = inject(EventService);
  private readonly submitted = signal(false);

  readonly purchase = input.required<EventPurchase>();
  readonly saving = input.required<boolean>();
  readonly changed = output<EventChange>();
  readonly closed = output<void>();

  protected readonly today = todayInMalaysia();
  protected readonly draft = linkedSignal<Pick<PaymentDraft, 'reference' | 'paidOn'>>(() => ({
    reference: this.purchase().reference,
    paidOn: this.purchase().purchasedOn,
  }));
  protected readonly reason = signal('');
  protected readonly reasonMissing = computed(() => this.submitted() && !this.reason().trim());
  protected readonly shownProblems = computed(() =>
    this.submitted() ? referenceProblems(this.draft(), this.today) : {},
  );

  protected change(changes: Partial<PaymentDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  protected submit(): void {
    this.submitted.set(true);
    if (this.reasonMissing() || Object.keys(this.shownProblems()).length > 0) {
      return;
    }
    const { reference, paidOn } = this.draft();
    this.changed.emit({
      notice: 'Payment details corrected.',
      save: () =>
        this.events.correctPayment(
          this.purchase().id,
          { reference: reference.trim(), paidOn },
          this.reason().trim(),
        ),
    });
  }
}
