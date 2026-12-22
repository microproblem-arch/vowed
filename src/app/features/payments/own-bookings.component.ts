import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { REQUEST_STATUS } from '../bookings/booking-feedback';
import { COUPLE_PAGE_STYLES } from '../couple/couple-page.styles';
import {
  CheckoutRedirect,
  OWN_BOOKING_ERROR_MESSAGES,
  OwnBookingService,
  type OwnBooking,
  type OwnBookingErrorKind,
} from './own-booking.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: OwnBookingErrorKind }
  | { status: 'ready'; bookings: OwnBooking[] };

/** The customer's bookings. Unpaid ones can be withdrawn, and approved ones paid. */
@Component({
  selector: 'app-own-bookings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Your account</div>
        <h1>Bookings and payment</h1>
      </div>
      <a routerLink="/couple/bookings/new" class="vw-btn vw-btn--primary">New booking</a>
    </div>
    @if (actionError(); as error) {
      <p class="vw-pane note" role="alert">{{ messages[error] }}</p>
    }
    @let current = state();
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading your bookings…</p>
    } @else if (current.status === 'error') {
      <div class="vw-pane note" role="alert">
        <p>{{ messages[current.error] }}</p>
        <button type="button" class="vw-btn vw-btn--line" (click)="load()">Try again</button>
      </div>
    } @else {
      <ul>
        @for (item of current.bookings; track item.id) {
          <li class="vw-pane booking">
            <div class="row">
              <h2>{{ item.eventName }}</h2>
              <app-status-chip [kind]="chips[item.status].kind" [label]="label(item)" />
            </div>
            <p class="muted">
              {{ item.eventDate | date: 'EEEE, d MMMM y' }} · {{ item.venueName }}
            </p>
            <p>
              {{ item.packageName ?? 'Dua Dara will suggest a package' }}
              @if (item.priceSen !== null) {
                · <b>{{ formatRm(item.priceSen) }}</b>
              }
            </p>
            @if (item.status === 'submitted') {
              <p class="vw-hint">
                You can pay after Dua Dara approves this booking. Contact them to change its
                details.
              </p>
            }
            @if (item.canPayOnline) {
              <button
                type="button"
                class="vw-btn vw-btn--primary start"
                [disabled]="busy()"
                (click)="pay(item)"
              >
                {{ payingId() === item.id ? 'Opening the bank…' : 'Pay with FPX' }}
              </button>
            }
            @if (item.latestPayment; as payment) {
              <a [routerLink]="['/couple/payments', payment.id]">See the latest payment</a>
            }
            @if (withdrawingId() === item.id) {
              <div class="row withdraw" role="group" aria-label="Withdraw this booking">
                <span>Withdraw this booking? This cannot be undone.</span>
                <span class="actions">
                  <button
                    type="button"
                    class="vw-btn vw-btn--line"
                    [disabled]="busy()"
                    (click)="withdraw(item)"
                  >
                    {{ busy() ? 'Withdrawing…' : 'Yes, withdraw' }}
                  </button>
                  <button
                    type="button"
                    class="vw-btn vw-btn--line"
                    [disabled]="busy()"
                    (click)="withdrawingId.set(null)"
                  >
                    Keep it
                  </button>
                </span>
              </div>
            } @else if (canWithdraw(item)) {
              <button
                type="button"
                class="vw-btn vw-btn--line start"
                [disabled]="busy()"
                (click)="withdrawingId.set(item.id)"
              >
                Withdraw booking
              </button>
            }
          </li>
        } @empty {
          <li class="vw-pane note">You have no bookings yet.</li>
        }
      </ul>
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      ul {
        display: grid;
        gap: 16px;
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .booking {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 20px;
      }

      .withdraw {
        flex-wrap: wrap;
      }

      .actions {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .start {
        align-self: flex-start;
      }

      p {
        margin: 0;
      }

      p.note {
        color: var(--v-text);
      }
    `,
  ],
})
export class OwnBookingsComponent {
  private readonly bookings = inject(OwnBookingService);
  private readonly checkout = inject(CheckoutRedirect);

  protected readonly state = signal<PageState>({ status: 'loading' });
  /** A payment or withdrawal is being sent. */
  protected readonly busy = signal(false);
  protected readonly payingId = signal<string | null>(null);
  /** The booking whose withdrawal waits for a second click. */
  protected readonly withdrawingId = signal<string | null>(null);
  protected readonly actionError = signal<OwnBookingErrorKind | null>(null);
  protected readonly chips = REQUEST_STATUS;
  protected readonly messages = OWN_BOOKING_ERROR_MESSAGES;
  protected readonly formatRm = formatRm;

  constructor() {
    void this.load();
  }

  protected label(item: OwnBooking): string {
    if (item.status === 'submitted') {
      return 'Waiting for approval';
    }
    return item.latestPayment?.status === 'pending' && item.status === 'approved'
      ? 'Payment processing'
      : REQUEST_STATUS[item.status].label;
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.bookings.listBookings();
    this.state.set(
      result.ok
        ? { status: 'ready', bookings: result.value }
        : { status: 'error', error: result.error },
    );
  }

  protected async pay(item: OwnBooking): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.withdrawingId.set(null);
    this.actionError.set(null);
    this.busy.set(true);
    this.payingId.set(item.id);
    const result = await this.bookings.start(item.id);
    if (result.ok) {
      await this.checkout.open(result.value);
    } else {
      this.actionError.set(result.error);
      await this.load();
    }
    this.payingId.set(null);
    this.busy.set(false);
  }

  /** The bank must decide a payment that it is still processing first. */
  protected canWithdraw(item: OwnBooking): boolean {
    return (
      (item.status === 'submitted' || item.status === 'approved') &&
      item.latestPayment?.status !== 'pending'
    );
  }

  protected async withdraw(item: OwnBooking): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.actionError.set(null);
    this.busy.set(true);
    const result = await this.bookings.withdraw(item.id);
    if (!result.ok) {
      this.actionError.set(result.error);
    }
    this.withdrawingId.set(null);
    await this.load();
    this.busy.set(false);
  }
}
