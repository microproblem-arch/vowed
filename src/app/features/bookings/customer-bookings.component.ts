import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { todayInMalaysia } from '../../core/business-date';
import { formatRm } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { CustomerService, type Customer } from '../customers/customer.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import { REQUEST_STATUS, eventStatus, loadError } from './booking-feedback';
import {
  BOOKING_PAGE_SIZE,
  BookingService,
  type BookingErrorKind,
  type BookingRequestPage,
  type CustomerEvent,
} from './booking.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: BookingErrorKind }
  | {
      status: 'ready';
      customer: Customer;
      unpaid: BookingRequestPage;
      events: CustomerEvent[];
    };

/** One customer's bookings: those not paid yet, and the events they paid for. */
@Component({
  selector: 'app-customer-bookings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingErrorComponent, DatePipe, IconComponent, RouterLink, StatusChipComponent],
  template: `
    @let current = state();
    <div class="head">
      <div>
        <div class="crumbs">
          Admin / Customers
          {{ current.status === 'ready' ? '/ ' + current.customer.fullName : '' }}
        </div>
        <h1>Event bookings</h1>
      </div>
      <div class="actions">
        <a [routerLink]="customerLink" class="vw-btn vw-btn--line">Customer details</a>
        @if (current.status === 'ready' && current.customer.isActive) {
          <a routerLink="new" class="vw-btn vw-btn--primary">
            <app-icon name="plus" [size]="18" />New booking
          </a>
        }
      </div>
    </div>
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading bookings…</p>
    } @else if (current.status === 'error') {
      <app-booking-error
        title="Bookings could not be loaded"
        [error]="current.error"
        (reload)="load()"
      />
    } @else {
      @if (!current.customer.isActive) {
        <p class="vw-card info">
          This customer is deactivated, so new bookings and payments are not possible.
        </p>
      }
      <section class="vw-card table-card">
        <h2 class="table-title">Unpaid bookings</h2>
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Wedding date</th>
                <th scope="col">Package</th>
                <th scope="col">Total</th>
                <th scope="col">Status</th>
                <th scope="col"><span class="vw-visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (item of current.unpaid.requests; track item.id) {
                <tr>
                  <td>
                    <div class="vw-hint vw-reference">{{ item.reference }}</div>
                    <b>{{ item.eventName }}</b>
                  </td>
                  <td>{{ item.eventDate | date: 'd MMM y' }}</td>
                  <td>{{ item.agreedPackage?.contents?.name ?? 'Not chosen' }}</td>
                  <td>{{ item.totalSen === null ? '–' : formatRm(item.totalSen) }}</td>
                  <td class="status-cell">
                    <app-status-chip
                      [kind]="requestChips[item.status].kind"
                      [label]="requestChips[item.status].label"
                    />
                  </td>
                  <td>
                    <a
                      [routerLink]="['/admin/bookings', item.id]"
                      [attr.aria-label]="'Open ' + item.eventName"
                      >Open</a
                    >
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="6" class="muted">No unpaid bookings.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
        @if (current.unpaid.hasNextPage) {
          <p class="vw-hint more">
            Showing the newest {{ pageSize }}. The others are on the
            <a routerLink="/admin/bookings">Bookings page</a>.
          </p>
        }
      </section>
      <section class="vw-card table-card">
        <h2 class="table-title">Paid events</h2>
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Wedding date</th>
                <th scope="col">Package</th>
                <th scope="col">Paid</th>
                <th scope="col">Album kept until</th>
                <th scope="col">Status</th>
                <th scope="col"><span class="vw-visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (item of current.events; track item.id) {
                @let chip = eventStatus(item, today);
                <tr>
                  <td>
                    <b>{{ item.eventName }}</b>
                  </td>
                  <td>{{ item.eventDate | date: 'd MMM y' }}</td>
                  <td>{{ item.packageName }}</td>
                  <td>
                    {{ formatRm(item.paidSen) }}
                    @if (item.isSimulated) {
                      <div class="vw-hint">Simulated, not revenue</div>
                    }
                  </td>
                  <td>{{ item.retentionEndsOn | date: 'd MMM y' }}</td>
                  <td class="status-cell">
                    <app-status-chip [kind]="chip.kind" [label]="chip.label" />
                  </td>
                  <td>
                    <a
                      [routerLink]="['/admin/events', item.id]"
                      [attr.aria-label]="'Open event ' + item.eventName"
                      >Open</a
                    >
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="7" class="muted">No paid events yet.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    }
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      table {
        min-width: 720px;
      }

      p {
        margin: 0;
      }

      .more {
        padding: 10px 0;
      }
    `,
  ],
})
export class CustomerBookingsComponent {
  private readonly bookings = inject(BookingService);
  private readonly customers = inject(CustomerService);
  private readonly customerId = inject(ActivatedRoute).snapshot.paramMap.get('customerId') ?? '';

  protected readonly customerLink = ['/admin/customers', this.customerId];
  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly pageSize = BOOKING_PAGE_SIZE;
  protected readonly requestChips = REQUEST_STATUS;
  protected readonly eventStatus = eventStatus;
  protected readonly today = todayInMalaysia();
  protected readonly formatRm = formatRm;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const { customerId } = this;
    const [customer, unpaid, events] = await Promise.all([
      this.customers.getCustomer(customerId),
      this.bookings.listRequests({ status: 'open', customerId }, 0),
      this.bookings.listCustomerEvents(customerId),
    ]);
    if (!customer.ok) {
      this.state.set({ status: 'error', error: loadError(customer.error.kind) });
    } else if (!unpaid.ok) {
      this.state.set({ status: 'error', error: unpaid.error });
    } else if (!events.ok) {
      this.state.set({ status: 'error', error: events.error });
    } else {
      this.state.set({
        status: 'ready',
        customer: customer.value,
        unpaid: unpaid.value,
        events: events.value,
      });
    }
  }
}
