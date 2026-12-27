import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { todayInMalaysia } from '../../core/business-date';
import { formatRm } from '../../core/models/booking.model';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import {
  type PaymentDraft,
  paymentProblems,
  toPayment,
  uploadsHaveEnded,
} from './booking-validation';
import type { AgreedPackage, BookingErrorKind, BookingRequest, Payment } from './booking.service';

/** The form for a payment that Dua Dara checked. The booking page saves it. */
@Component({
  selector: 'app-booking-payment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingErrorComponent, FormsModule],
  template: `
    @let values = draft();
    @let issues = shownProblems();
    <form class="vw-card box" novalidate (ngSubmit)="confirm()">
      <h2>Confirm payment</h2>
      @if (uploadsEnded()) {
        <p class="problem">
          Guest uploads for this wedding date have already ended, so the couple could not publish
          the event. Correct the wedding date first.
        </p>
      }
      <div class="two">
        <label class="vw-field">
          Amount received (RM)
          <input
            class="vw-input"
            type="number"
            min="0"
            step="0.01"
            name="amount"
            [attr.aria-invalid]="issues.amountRm ? true : null"
            [ngModel]="values.amountRm"
            (ngModelChange)="change({ amountRm: $event })"
          />
          @if (issues.amountRm) {
            <span class="problem">{{ issues.amountRm }}</span>
          } @else {
            <span class="vw-hint">
              Must equal the booking total of {{ formatRm(totalSen()) }}. Part payments are not
              accepted.
            </span>
          }
        </label>
        <label class="vw-field">
          Payment reference
          <input
            class="vw-input"
            name="reference"
            autocomplete="off"
            placeholder="e.g. bank transfer ref."
            [attr.aria-invalid]="issues.reference ? true : null"
            [ngModel]="values.reference"
            (ngModelChange)="change({ reference: $event })"
          />
          @if (issues.reference) {
            <span class="problem">{{ issues.reference }}</span>
          }
          <span class="vw-hint">
            Use the bank’s reference, not the booking reference. Each payment can be recorded once.
          </span>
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
      <label class="confirm">
        <input
          type="checkbox"
          name="verified"
          [ngModel]="values.verified"
          (ngModelChange)="change({ verified: $event })"
        />
        Payment verified manually by Dua Dara
      </label>
      @if (issues.verified) {
        <span class="problem">{{ issues.verified }}</span>
      }
      <span class="vw-hint">
        Check the wedding details, package and add-ons first. After this, only the reference and
        date of the payment can be corrected.
      </span>
      @if (error(); as failure) {
        <app-booking-error
          title="Payment not confirmed"
          [error]="failure"
          (reload)="reload.emit()"
        />
      }
      <button type="submit" class="vw-btn vw-btn--primary start" [disabled]="saving()">
        {{ saving() ? 'Confirming payment…' : 'Confirm payment and create event' }}
      </button>
    </form>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      p {
        margin: 0;
      }

      .confirm {
        align-items: center;
        display: flex;
        font-size: 14px;
        gap: 10px;
        min-height: 44px;
      }

      .confirm input {
        accent-color: var(--v-primary);
        height: 18px;
        width: 18px;
      }
    `,
  ],
})
export class BookingPaymentComponent {
  private readonly submitted = signal(false);

  readonly request = input.required<BookingRequest>();
  readonly agreed = input.required<AgreedPackage>();
  readonly totalSen = input.required<number>();
  readonly saving = input.required<boolean>();
  readonly error = input.required<BookingErrorKind | null>();
  readonly confirmed = output<Payment>();
  readonly reload = output<void>();

  protected readonly today = todayInMalaysia();
  protected readonly formatRm = formatRm;
  /** The amount starts empty, so it is typed from the bank statement and really compared. */
  protected readonly draft = signal<PaymentDraft>({
    amountRm: null,
    reference: '',
    paidOn: this.today,
    verified: false,
  });
  protected readonly shownProblems = computed(() =>
    this.submitted() ? paymentProblems(this.draft(), this.today, this.totalSen()) : {},
  );
  protected readonly uploadsEnded = computed(() =>
    uploadsHaveEnded(this.request().eventDate, this.agreed().contents.uploadDays, this.today),
  );
  protected change(changes: Partial<PaymentDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  protected confirm(): void {
    this.submitted.set(true);
    if (Object.keys(this.shownProblems()).length === 0) {
      this.confirmed.emit(toPayment(this.draft()));
    }
  }
}
