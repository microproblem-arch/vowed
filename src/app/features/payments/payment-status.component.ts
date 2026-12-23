import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { COUPLE_PAGE_STYLES } from '../couple/couple-page.styles';
import {
  CheckoutRedirect,
  OWN_BOOKING_ERROR_MESSAGES,
  OwnBookingService,
  type OnlinePayment,
  type OwnBookingErrorKind,
  type PaymentStatus,
} from './own-booking.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: OwnBookingErrorKind }
  | { status: 'ready'; payment: OnlinePayment };

const TEXT: Record<PaymentStatus, { title: string; body: string }> = {
  started: {
    title: 'Payment not finished',
    body: 'The bank has not reported a payment yet. You can continue at the bank.',
  },
  pending: {
    title: 'Payment processing',
    body: 'The bank is still processing your payment. Do not pay again.',
  },
  succeeded: { title: 'Payment received', body: 'Thank you. Your event is booked.' },
  failed: {
    title: 'Payment failed',
    body: 'The bank did not accept the payment. Your booking is kept, and you can try again.',
  },
  cancelled: {
    title: 'Payment cancelled',
    body: 'Nothing was paid. Your booking is kept, and you can try again.',
  },
  review: {
    title: 'Dua Dara is checking your payment',
    body: 'The payment could not be matched to your booking. Do not pay again. Contact Dua Dara.',
  },
  resolved: {
    title: 'Payment checked',
    body: 'Dua Dara checked this payment. Contact them if you have a question about it.',
  },
};

/**
 * Where the customer returns to from the bank. It always asks the backend for the status, and ignores
 * anything in the address.
 */
@Component({
  selector: 'app-payment-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @let current = state();
    @if (current.status === 'loading') {
      <h1>Payment</h1>
      <p class="muted" role="status">Checking the payment…</p>
    } @else if (current.status === 'error') {
      <h1>Payment</h1>
      <p role="alert">{{ messages[current.error] }}</p>
    } @else {
      @let payment = current.payment;
      <h1>{{ text[payment.status].title }}</h1>
      <section class="vw-pane box" role="status">
        @if (payment.isSimulated) {
          <b class="simulated">Simulated payment. No money was moved.</b>
        }
        <p>{{ text[payment.status].body }}</p>
        <p class="muted">{{ payment.eventName }} · {{ formatRm(payment.amountSen) }}</p>
        @if (payment.status === 'succeeded') {
          <div class="actions">
            <a routerLink="/couple/events" class="vw-btn vw-btn--primary">Set up your event</a>
          </div>
        }
        @if (payment.status === 'started' || payment.status === 'pending') {
          <div class="actions">
            <button type="button" class="vw-btn vw-btn--primary" (click)="load()">
              Check again
            </button>
            @if (payment.checkoutUrl; as url) {
              <button type="button" class="vw-btn vw-btn--line" (click)="checkout.open(url)">
                Continue at the bank
              </button>
            }
          </div>
        }
      </section>
    }
    <a routerLink="/couple/bookings">Back to your bookings</a>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .box {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 22px;
      }

      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }

      .simulated {
        color: var(--v-warning);
      }

      p {
        margin: 0;
      }
    `,
  ],
})
export class PaymentStatusComponent {
  private readonly payments = inject(OwnBookingService);
  private readonly paymentId = inject(ActivatedRoute).snapshot.paramMap.get('paymentId') ?? '';

  protected readonly checkout = inject(CheckoutRedirect);
  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly text = TEXT;
  protected readonly messages = OWN_BOOKING_ERROR_MESSAGES;
  protected readonly formatRm = formatRm;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.payments.getPayment(this.paymentId);
    this.state.set(
      result.ok
        ? { status: 'ready', payment: result.value }
        : { status: 'error', error: result.error },
    );
  }
}
