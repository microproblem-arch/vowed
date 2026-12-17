import { ChangeDetectionStrategy, Component } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SAMPLE_BOOKINGS, SAMPLE_PACKAGES } from '../../core/data/sample-bookings';
import { BookingStatus } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { MeterComponent } from '../../shared/ui/meter.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatCardComponent } from '../../shared/ui/stat-card.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

/** A customer's event bookings. Each booking has its own package; only drafts can change. */
@Component({
  selector: 'app-customer-bookings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    FormsModule,
    IconComponent,
    MeterComponent,
    RouterLink,
    SampleBadgeComponent,
    StatCardComponent,
    StatusChipComponent,
  ],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Customers / [Customer name]</div>
        <h1>Event bookings</h1>
      </div>
      <div class="actions">
        <a routerLink=".." class="vw-btn vw-btn--line">Customer details</a>
        <a routerLink="new" class="vw-btn vw-btn--primary">
          <app-icon name="plus" [size]="18" />New booking
        </a>
      </div>
    </div>
    <div class="row">
      <span class="muted">[Customer name] · customer since [date]</span>
      <app-sample-badge label="Sample data" />
    </div>
    <div class="stats">
      <app-stat-card
        label="Event bookings"
        [value]="bookings.length"
        sub="each with its own package"
      />
      <app-stat-card label="Live now" [value]="count('published')" sub="capacity locked" />
      <app-stat-card label="Draft" [value]="count('draft')" sub="can still be changed" />
      <app-stat-card label="Completed" [value]="count('completed')" sub="retention ended" />
    </div>
    <section class="vw-card table-card">
      <h2 class="table-title">Bookings</h2>
      <div class="scroll">
        <table class="vw-table">
          <thead>
            <tr>
              <th>Event</th>
              <th>Date</th>
              <th>Package</th>
              <th>Guests</th>
              <th>Photos / guest</th>
              <th>Internal</th>
              <th>Usage</th>
              <th>Status</th>
              <th><span class="vw-visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            @for (booking of bookings; track booking.id) {
              <tr [class.draft]="booking.status === 'draft'">
                <td>
                  <b>[Event] · {{ booking.eventName }}</b>
                </td>
                <td>{{ booking.eventDate }}</td>
                <td>{{ booking.packageName }}</td>
                <td>{{ booking.guestCapacity.toLocaleString() }}</td>
                <td>{{ booking.photosPerGuest }}</td>
                <td class="muted">{{ booking.internalStorageGb }} GB</td>
                <td class="usage">
                  @if (booking.usedStorageGb && booking.internalStorageGb) {
                    <div class="vw-hint">
                      {{ booking.usedStorageGb }} / {{ booking.internalStorageGb }} GB
                    </div>
                    <app-meter
                      [value]="(booking.usedStorageGb / booking.internalStorageGb) * 100"
                      [ariaLabel]="'Storage used by ' + booking.eventName"
                    />
                  } @else {
                    <span class="vw-hint">Not started</span>
                  }
                </td>
                <td class="status-cell">
                  @switch (booking.status) {
                    @case ('published') {
                      <app-status-chip kind="live" /> <app-status-chip kind="locked" />
                    }
                    @case ('completed') {
                      <app-status-chip kind="completed" />
                    }
                    @default {
                      <app-status-chip kind="draft" />
                    }
                  }
                </td>
                <td>
                  <a
                    [routerLink]="['/admin/storage', booking.id]"
                    [attr.aria-label]="'Storage details for ' + booking.eventName"
                  >
                    Details
                  </a>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
    <div class="cols">
      @if (draft; as booking) {
        <form class="vw-card box half">
          <div class="row">
            <h2>Before publishing · {{ booking.eventName }}</h2>
            <app-status-chip kind="draft" />
          </div>
          <div class="two">
            <label class="vw-field">
              Package
              <select class="vw-input" name="package" [ngModel]="booking.packageId">
                @for (item of packages; track item.id) {
                  <option [value]="item.id">{{ item.name }}</option>
                }
              </select>
            </label>
            <label class="vw-field">
              Internal allocation (GB)
              <input
                class="vw-input"
                type="number"
                name="allocation"
                [ngModel]="booking.internalStorageGb"
              />
            </label>
          </div>
          <label class="vw-field">
            Reason for change
            <input
              class="vw-input"
              name="reason"
              placeholder="e.g. customer confirmed a smaller guest list"
            />
          </label>
          <span class="vw-hint">
            Draft bookings can be corrected here. Once the couple publishes, the package and
            allocation lock until the event ends.
          </span>
          <button type="button" class="vw-btn vw-btn--primary start" disabled>Save changes</button>
        </form>
      }
      <section class="vw-card box half">
        <h2>Booking history</h2>
        @for (entry of history; track $index) {
          <div class="history-item">
            <span class="dot"></span>
            <div class="grow">
              <b>{{ entry.title }}</b>
              <div class="muted small">{{ entry.detail }}</div>
            </div>
            <div class="vw-hint when">[date]<br />by {{ entry.by }}</div>
          </div>
        }
      </section>
    </div>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .stats {
        grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
      }

      table {
        min-width: 1000px;
      }

      tr.draft {
        background: var(--v-secondary);
      }

      .usage {
        min-width: 170px;
      }

      .half {
        flex: 1 1 380px;
      }

      .history-item {
        border-bottom: 1px solid rgb(48 59 45 / 0.08);
        display: flex;
        font-size: 14px;
        gap: 14px;
        padding: 12px 0;
      }

      .dot {
        background: var(--v-accent);
        border-radius: 5px;
        flex: none;
        height: 10px;
        margin-top: 5px;
        width: 10px;
      }

      .grow {
        flex: 1;
      }

      .when {
        text-align: right;
      }
    `,
  ],
})
export class CustomerBookingsComponent {
  // SAMPLE: load the bookings of the customer in :customerId.
  protected readonly bookings = SAMPLE_BOOKINGS;
  protected readonly packages = SAMPLE_PACKAGES;
  protected readonly draft = this.bookings.find((booking) => booking.status === 'draft');
  protected readonly history = [
    {
      title: 'Booking confirmed · Grand',
      detail: 'Tandang · payment ref. verified',
      by: '[Admin]',
    },
    {
      title: 'Event published · capacity locked',
      detail: 'Sanding · Classic · 500 guests, 20 photos',
      by: 'Couple',
    },
    {
      title: 'Booking confirmed · Classic',
      detail: 'Sanding · payment ref. verified',
      by: '[Admin]',
    },
    { title: 'Album retention ended', detail: 'Nikah · Intimate', by: 'System' },
  ];

  protected count(status: BookingStatus): number {
    return this.bookings.filter((booking) => booking.status === status).length;
  }
}
