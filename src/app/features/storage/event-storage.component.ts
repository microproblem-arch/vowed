import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SAMPLE_BOOKINGS } from '../../core/data/sample-bookings';
import { IconComponent } from '../../shared/ui/icon.component';
import { MeterComponent } from '../../shared/ui/meter.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatCardComponent } from '../../shared/ui/stat-card.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

/** Days with at least this many uploads are drawn as peaks in the primary colour. */
const PEAK_UPLOADS = 62;

/** One event's internal storage, usage and allocation. Admin only. */
@Component({
  selector: 'app-event-storage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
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
        <div class="crumbs">Admin / Storage / [Event] · {{ booking.eventName }}</div>
        <h1>Event storage</h1>
      </div>
      <a routerLink=".." class="vw-btn vw-btn--line">All events</a>
    </div>
    <div class="vw-card row event">
      <div>
        <b class="event-name">[Event] · {{ booking.eventName }}</b>
        <div class="vw-hint">
          [Customer] · {{ booking.packageName }} package · wedding {{ booking.eventDate }} ·
          published {{ booking.publishedAt }}
        </div>
      </div>
      <div class="actions">
        <app-status-chip kind="live" /><app-status-chip kind="locked" />
        <app-sample-badge label="Sample data" />
      </div>
    </div>
    <div class="cols">
      <section class="vw-card box storage">
        <div class="row">
          <h2>Internal storage</h2>
          <span class="admin-only">Admin only</span>
        </div>
        <div class="vw-serif used">
          {{ usedGb }} <span>of {{ allocatedGb }} GB</span>
        </div>
        <app-meter [value]="percentUsed" [height]="12" ariaLabel="Storage used" />
        <div class="row small muted">
          <span>{{ (allocatedGb - usedGb).toFixed(1) }} GB headroom</span>
          <b>{{ percentUsed }}% used</b>
        </div>
      </section>
      <div class="grid">
        <app-stat-card label="Photos uploaded" value="6,270" sub="avg 1.5 MB each" />
        <app-stat-card label="Contributing guests" value="318" sub="uploaded at least one" />
        <app-stat-card
          label="Guests joined"
          value="402"
          [sub]="'of ' + booking.guestCapacity + ' capacity'"
        >
          <app-meter [value]="80" tone="neutral" ariaLabel="Guests joined" />
        </app-stat-card>
        <app-stat-card
          label="Expected attendance"
          [value]="booking.expectedAttendance"
          sub="from requirements"
        />
        <app-stat-card
          label="Photos per guest"
          [value]="booking.photosPerGuest"
          sub="fixed by package"
        />
        <app-stat-card
          label="Retention"
          [value]="booking.retentionMonths + ' mo'"
          sub="until [date]"
        />
      </div>
    </div>
    <div class="cols">
      <section class="vw-card box chart">
        <div class="row">
          <h2>Photos uploaded per day</h2>
          <span class="vw-hint">7 days either side of the wedding</span>
        </div>
        <div class="bars" role="img" aria-label="Uploads peak on the wedding day and the day after">
          @for (count of uploadsPerDay; track $index) {
            <span
              [style.height.%]="(count / maxPerDay) * 100"
              [class.peak]="count >= peakUploads"
            ></span>
          }
        </div>
        <div class="row vw-hint"><span>−7 days</span><b>Wedding day</b><span>+6 days</span></div>
      </section>
      <section class="vw-card box allocation">
        <h2>Allocation</h2>
        <label class="vw-field">
          Internal allocation (GB)
          <input class="vw-input" [value]="allocatedGb" disabled />
        </label>
        <div class="lock">
          <app-icon name="lock" [size]="18" />
          <span>
            Locked on {{ booking.publishedAt }} when the couple published this event. Package and
            allocation can only change while a booking is in draft.
          </span>
        </div>
        <label class="vw-field">
          Internal note
          <input class="vw-input" placeholder="e.g. heavy upload day expected" />
        </label>
        <button type="button" class="vw-btn vw-btn--line start" disabled>Save note</button>
      </section>
    </div>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .event {
        padding: 18px 22px;
      }

      .event-name {
        font-size: 18px;
      }

      .storage {
        flex: 1 1 360px;
      }

      .used {
        font-size: 52px;
        font-weight: 600;
        line-height: 1;
      }

      .used span {
        color: var(--v-text-subtle);
        font-size: 26px;
      }

      .grid {
        display: grid;
        flex: 2 1 520px;
        gap: 12px;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      }

      .chart {
        flex: 2 1 520px;
      }

      .allocation {
        flex: 1 1 340px;
      }

      .bars {
        align-items: flex-end;
        border-bottom: 1px solid rgb(48 59 45 / 0.14);
        display: flex;
        gap: 6px;
        height: 160px;
      }

      .bars span {
        background: var(--v-accent);
        border-radius: 6px 6px 2px 2px;
        flex: 1;
        max-width: 34px;
      }

      .bars span.peak {
        background: var(--v-primary);
      }

      .lock {
        color: var(--v-text-muted);
        display: flex;
        font-size: 13px;
        gap: 10px;
        line-height: 1.5;
      }

      .lock app-icon {
        color: var(--v-primary);
      }
    `,
  ],
})
export class EventStorageComponent {
  // SAMPLE: load the booking in :bookingId. Every link opens the same sample event for now.
  protected readonly booking = SAMPLE_BOOKINGS[1];
  protected readonly allocatedGb = this.booking.internalStorageGb ?? 0;
  protected readonly usedGb = this.booking.usedStorageGb ?? 0;
  protected readonly percentUsed = this.allocatedGb
    ? Math.round((this.usedGb / this.allocatedGb) * 100)
    : 0;
  protected readonly uploadsPerDay = [2, 3, 2, 4, 6, 9, 14, 96, 62, 18, 8, 5, 3, 2];
  protected readonly maxPerDay = Math.max(...this.uploadsPerDay);
  protected readonly peakUploads = PEAK_UPLOADS;
}
