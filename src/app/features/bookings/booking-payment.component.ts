import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  resource,
  signal,
} from '@angular/core';
import { DatePipe } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { todayInMalaysia } from '../../core/business-date';
import { formatRm } from '../../core/models/booking.model';
import { toSen } from '../packages/package-validation';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import {
  type PaymentDraft,
  paymentProblems,
  toPayment,
  uploadsHaveEnded,
} from './booking-validation';
import {
  BookingService,
  type AgreedPackage,
  type BookingErrorKind,
  type BookingRequest,
  type Payment,
} from './booking.service';

/** The form for a payment that Dua Dara checked. The booking page saves it. */
@Component({
  selector: 'app-booking-payment',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingErrorComponent, DatePipe, FormsModule],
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
          } @else if (differsFromAgreed()) {
            <span class="problem"
              >This differs from the agreed {{ formatRm(agreed().priceSen) }}.</span
            >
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
          <span class="vw-hint">Each payment can be recorded once.</span>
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
      @if (replaceableEvents.value() === null) {
        <p class="problem">
          Cancelled events could not be loaded, so this booking cannot replace one yet.
          <button type="button" class="vw-btn vw-btn--line" (click)="replaceableEvents.reload()">
            Load again
          </button>
        </p>
      }
      @if (replaceableEvents.value()?.length) {
        <label class="vw-field">
          Replaces a cancelled event
          <select
            class="vw-input"
            name="replacedEventId"
            [ngModel]="values.replacedEventId"
            (ngModelChange)="change({ replacedEventId: $event })"
          >
            <option [ngValue]="null">No, this is a new purchase</option>
            @for (event of replaceableEvents.value(); track event.id) {
              <option [ngValue]="event.id">
                {{ event.eventName }}, {{ event.eventDate | date: 'd MMM y' }}
              </option>
            }
          </select>
          <span class="vw-hint">
            Choose the event when its payment is used again. Enter everything paid for the new
            event, including what was paid before.
          </span>
        </label>
      }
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
        Check the wedding details and package first. A confirmed payment cannot be edited here.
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
  private readonly bookings = inject(BookingService);
  private readonly submitted = signal(false);

  readonly request = input.required<BookingRequest>();
  readonly agreed = input.required<AgreedPackage>();
  readonly saving = input.required<boolean>();
  readonly error = input.required<BookingErrorKind | null>();
  readonly confirmed = output<Payment>();
  readonly reload = output<void>();

  protected readonly today = todayInMalaysia();
  protected readonly formatRm = formatRm;
  protected readonly draft = linkedSignal<PaymentDraft>(() => ({
    amountRm: this.agreed().priceSen / 100,
    reference: '',
    paidOn: this.today,
    replacedEventId: null,
    verified: false,
  }));
  protected readonly shownProblems = computed(() =>
    this.submitted() ? paymentProblems(this.draft(), this.today) : {},
  );
  protected readonly differsFromAgreed = computed(() => {
    const { amountRm } = this.draft();
    return amountRm !== null && toSen(amountRm) !== this.agreed().priceSen;
  });
  protected readonly uploadsEnded = computed(() =>
    uploadsHaveEnded(this.request().eventDate, this.agreed().contents.uploadDays, this.today),
  );
  /** Null when loading failed. */
  protected readonly replaceableEvents = resource({
    params: () => this.request().customerId,
    loader: async ({ params: customerId }) => {
      const result = await this.bookings.listCustomerEvents(customerId);
      if (!result.ok) {
        return null;
      }
      const events = result.value;
      const replacedIds = new Set(events.map((event) => event.replacesEventId));
      return events.filter((event) => event.status === 'cancelled' && !replacedIds.has(event.id));
    },
  });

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
