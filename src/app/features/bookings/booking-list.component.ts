import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import { REQUEST_STATUS } from './booking-feedback';
import {
  BOOKING_PAGE_SIZE,
  BookingService,
  type BookingErrorKind,
  type BookingRequestPage,
  type RequestFilter,
} from './booking.service';

type ListState =
  | { status: 'loading' }
  | { status: 'loaded'; page: BookingRequestPage }
  | { status: 'error'; error: BookingErrorKind };

/** Bookings of every customer, starting with those that are not paid yet. */
@Component({
  selector: 'app-booking-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingErrorComponent, DatePipe, IconComponent, RouterLink, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Bookings</div>
        <h1>Bookings</h1>
      </div>
      <a routerLink="/admin/customers" class="vw-btn vw-btn--line">Choose a customer to book for</a>
    </div>
    <div class="vw-card info">
      <app-icon name="info" [size]="20" />
      <span>
        <b>Approve a booking, then send the customer the payment instructions.</b> It becomes an
        event when you confirm the payment. Until then you can correct or cancel it.
      </span>
    </div>
    <div class="actions" role="group" aria-label="Filter bookings by status">
      @for (option of filters; track option.label) {
        <button
          type="button"
          class="vw-tab"
          [attr.aria-pressed]="filter() === option.value"
          (click)="show(option.value)"
        >
          {{ option.label }}
        </button>
      }
    </div>
    @let current = state();
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading bookings…</p>
    } @else if (current.status === 'error') {
      <app-booking-error
        title="Bookings could not be loaded"
        [error]="current.error"
        (reload)="load(pageIndex())"
      />
    } @else {
      <section class="vw-card table-card">
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Customer</th>
                <th scope="col">Wedding date</th>
                <th scope="col">Package</th>
                <th scope="col">Total</th>
                <th scope="col">Received</th>
                <th scope="col">Status</th>
                <th scope="col"><span class="vw-visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (item of current.page.requests; track item.id) {
                <tr>
                  <td>
                    <b>{{ item.eventName }}</b>
                    <div class="vw-hint">{{ item.venueName }}</div>
                  </td>
                  <td>{{ item.customerName }}</td>
                  <td>{{ item.eventDate | date: 'd MMM y' }}</td>
                  <td>
                    @if (item.agreedPackage; as agreed) {
                      {{ agreed.contents.name }}
                      @if (item.addons.length) {
                        <div class="vw-hint">
                          + {{ item.addons.length }} add-on{{ item.addons.length > 1 ? 's' : '' }}
                        </div>
                      }
                    } @else {
                      <span class="muted">Not chosen</span>
                    }
                  </td>
                  <td>{{ item.totalSen === null ? '–' : formatRm(item.totalSen) }}</td>
                  <td>{{ item.createdAt | date: 'd MMM y' }}</td>
                  <td class="status-cell">
                    <app-status-chip
                      [kind]="chips[item.status].kind"
                      [label]="chips[item.status].label"
                    />
                  </td>
                  <td>
                    <a [routerLink]="item.id" [attr.aria-label]="'Open ' + item.eventName">Open</a>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="8" class="muted">No bookings here.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
      @if (pageIndex() > 0 || current.page.hasNextPage) {
        <nav class="actions" aria-label="Booking pages">
          <button
            type="button"
            class="vw-btn vw-btn--line"
            [disabled]="pageIndex() === 0"
            (click)="load(pageIndex() - 1)"
          >
            Previous
          </button>
          <button
            type="button"
            class="vw-btn vw-btn--line"
            [disabled]="!current.page.hasNextPage"
            (click)="load(pageIndex() + 1)"
          >
            Next
          </button>
        </nav>
      }
    }
  `,
  styles: [ADMIN_PAGE_STYLES, 'table { min-width: 820px; } p { margin: 0; }'],
})
export class BookingListComponent {
  private readonly bookings = inject(BookingService);
  private latestRequest = 0;

  protected readonly filters: readonly { value: RequestFilter | null; label: string }[] = [
    { value: 'open', label: 'Unpaid' },
    { value: 'submitted', label: 'Needs review' },
    { value: 'approved', label: 'Awaiting payment' },
    { value: 'booked', label: 'Booked' },
    { value: 'declined', label: 'Declined' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: 'withdrawn', label: 'Withdrawn' },
    { value: null, label: 'All' },
  ];
  protected readonly filter = signal<RequestFilter | null>('open');
  protected readonly pageIndex = signal(0);
  protected readonly state = signal<ListState>({ status: 'loading' });
  protected readonly chips = REQUEST_STATUS;
  protected readonly formatRm = formatRm;

  constructor() {
    void this.load(0);
  }

  protected show(filter: RequestFilter | null): void {
    this.filter.set(filter);
    void this.load(0);
  }

  protected async load(pageIndex: number): Promise<void> {
    const request = ++this.latestRequest;
    this.pageIndex.set(pageIndex);
    this.state.set({ status: 'loading' });
    const result = await this.bookings.listRequests(
      { status: this.filter() ?? undefined },
      pageIndex * BOOKING_PAGE_SIZE,
    );
    if (request !== this.latestRequest) {
      return; // Another filter or page replaced this one.
    }
    this.state.set(
      result.ok
        ? { status: 'loaded', page: result.value }
        : { status: 'error', error: result.error },
    );
  }
}
