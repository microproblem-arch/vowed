import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { REQUEST_STATUS } from '../bookings/booking-feedback';
import { BookingTotalComponent } from '../bookings/booking-total.component';
import { bookingWhatsappUrl } from '../bookings/booking-whatsapp';
import { COUPLE_PAGE_STYLES } from '../couple/couple-page.styles';
import { formatInclusions } from '../packages/package-feedback';
import { injectWhatsappNumber } from '../settings/whatsapp-number';
import {
  OWN_BOOKING_ERROR_MESSAGES,
  OwnBookingService,
  type OwnBooking,
  type OwnBookingErrorKind,
} from './own-booking.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: OwnBookingErrorKind }
  | { status: 'ready'; bookings: OwnBooking[] };

const WHATSAPP_GREETING = 'Hello Dua Dara, this is about my Vowed booking.';

/** The customer's bookings, with what each costs. Unpaid ones can be withdrawn. */
@Component({
  selector: 'app-own-bookings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingTotalComponent, DatePipe, RouterLink, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Your account</div>
        <h1>Bookings and payment</h1>
      </div>
      <a routerLink="/couple/bookings/new" class="vw-btn vw-btn--primary">New booking</a>
    </div>
    @if (sentId()) {
      <div class="vw-pane note sent" role="status">
        <p>
          <b>Your booking is saved.</b>
          @if (sentBooking(); as sent) {
            Its reference is <b class="vw-reference">{{ sent.reference }}</b>.
          }
          Dua Dara can see it and will check it. You do not need to do anything else now.
        </p>
        @if (sentBooking(); as sent) {
          @if (whatsappUrl(sent); as url) {
            <a class="vw-btn vw-btn--primary start" target="_blank" rel="noopener" [href]="url">
              Continue on WhatsApp
            </a>
          }
        }
      </div>
    }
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
              Booking reference <b class="vw-reference">{{ item.reference }}</b>
            </p>
            <p class="muted">
              {{ item.eventDate | date: 'EEEE, d MMMM y' }} · {{ item.venueName }}
            </p>
            @if (item.packageName && item.priceSen !== null && item.totalSen !== null) {
              <app-booking-total
                [packageName]="item.packageName + ' package'"
                [includes]="formatInclusions(item)"
                [priceSen]="item.priceSen"
                [addons]="item.addons"
                [totalSen]="item.totalSen"
              />
            } @else {
              <p>Dua Dara will suggest a package.</p>
            }
            @if (changeNotice(item); as notice) {
              <p><b>Your booking changed.</b> {{ notice }}</p>
            }
            @if (item.status === 'submitted') {
              <p class="vw-hint">
                Dua Dara checks this booking first. Contact them to change its details.
              </p>
            } @else if (item.status === 'approved') {
              <p>
                <b>Approved.</b> Dua Dara sends you the payment instructions on WhatsApp. Your event
                is created when they confirm your full payment. Write the booking reference in your
                payment details if your bank allows it.
              </p>
            } @else if (item.status === 'booked') {
              <p class="vw-hint">
                To move the date, cancel the event or ask about a refund, contact Dua Dara on
                WhatsApp. Cancelling does not refund your payment automatically.
              </p>
            }
            @if (whatsappUrl(item); as url) {
              <a class="vw-btn vw-btn--line start" target="_blank" rel="noopener" [href]="url">
                Ask about this booking on WhatsApp
              </a>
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

      .sent {
        display: flex;
        flex-direction: column;
        gap: 12px;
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
  private readonly whatsappNumber = injectWhatsappNumber();

  protected readonly state = signal<PageState>({ status: 'loading' });
  /** The booking that was just sent. The booking form passes its ID with the navigation. */
  protected readonly sentId = signal(
    inject(Router).currentNavigation()?.extras.info as string | undefined,
  );
  /** Only once it was read back, so nobody is sent to WhatsApp with an unsaved booking. */
  protected readonly sentBooking = computed(() => {
    const current = this.state();
    return current.status === 'ready'
      ? current.bookings.find((item) => item.id === this.sentId())
      : undefined;
  });
  /** A withdrawal is being sent. */
  protected readonly busy = signal(false);
  /** The booking whose withdrawal waits for a second click. */
  protected readonly withdrawingId = signal<string | null>(null);
  protected readonly actionError = signal<OwnBookingErrorKind | null>(null);
  protected readonly chips = REQUEST_STATUS;
  protected readonly formatInclusions = formatInclusions;
  protected readonly messages = OWN_BOOKING_ERROR_MESSAGES;

  constructor() {
    void this.load();
  }

  protected label({ status }: OwnBooking): string {
    return status === 'submitted' ? 'Waiting for approval' : REQUEST_STATUS[status].label;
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

  /** Null when there is no number, so the page still works without WhatsApp. */
  protected whatsappUrl(item: OwnBooking): string | null {
    const number = this.whatsappNumber();
    return number ? bookingWhatsappUrl(number, WHATSAPP_GREETING, item) : null;
  }

  /** Null when Dua Dara changed nothing that the customer still has to hear about. */
  protected changeNotice(item: OwnBooking): string | null {
    const { status, totalSen, approvedTotalSen, customerUpdateNeeded } = item;
    if (!customerUpdateNeeded || totalSen === null || !this.canWithdraw(item)) {
      return null;
    }
    if (status === 'approved') {
      return `Dua Dara changed the package or add-ons of this booking. The total is still ${formatRm(totalSen)}.`;
    }
    return approvedTotalSen === null || approvedTotalSen === totalSen
      ? 'Dua Dara changed the package or add-ons of this booking and will confirm it before you pay.'
      : `The total changed from ${formatRm(approvedTotalSen)} to ${formatRm(totalSen)}. Dua Dara will confirm it before you pay.`;
  }

  protected canWithdraw({ status }: OwnBooking): boolean {
    return status === 'submitted' || status === 'approved';
  }

  protected async withdraw(item: OwnBooking): Promise<void> {
    if (this.busy()) {
      return;
    }
    this.actionError.set(null);
    this.sentId.set(undefined);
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
