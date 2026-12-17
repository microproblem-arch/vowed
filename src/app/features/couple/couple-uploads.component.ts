import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SAMPLE_BOOKINGS, SAMPLE_UPLOADS } from '../../core/data/sample-bookings';
import { MeterComponent } from '../../shared/ui/meter.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatCardComponent } from '../../shared/ui/stat-card.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

interface FunnelStep {
  label: string;
  value: string;
  sub: string;
  percent: number;
}

/** How guests joined and shared photos for the selected event. No storage figures. */
@Component({
  selector: 'app-couple-uploads',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [MeterComponent, RouterLink, SampleBadgeComponent, StatCardComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event · guest uploads</div>
        <h1>Guest uploads</h1>
      </div>
    </div>
    <div class="stats">
      <app-stat-card
        label="Photos shared"
        [value]="uploads.photosShared.toLocaleString()"
        sub="by your guests"
      />
      <app-stat-card
        label="Guests joined"
        [value]="uploads.guestsJoined"
        [sub]="'of up to ' + booking.guestCapacity"
      >
        <app-meter
          [value]="percentOfCapacity(uploads.guestsJoined)"
          tone="neutral"
          ariaLabel="Guests joined"
        />
      </app-stat-card>
      <app-stat-card
        label="Contributing guests"
        [value]="uploads.contributingGuests"
        sub="shared at least one photo"
      />
      <app-stat-card label="Guest wishes" [value]="uploads.wishes" sub="newest 2 hours ago" />
    </div>
    <div class="cols">
      <section class="vw-pane wide funnel">
        <div class="row">
          <h2>From guests to photos</h2>
          <app-sample-badge label="Sample data" />
        </div>
        @for (step of funnel; track step.label) {
          <div class="funnel-row">
            <div>
              <b>{{ step.label }}</b>
              <div class="vw-hint" [class.pending]="step.value === '—'">{{ step.sub }}</div>
            </div>
            <div class="vw-serif count" [class.dim]="step.value === '—'">{{ step.value }}</div>
            <div>
              @if (step.percent) {
                <app-meter
                  [value]="step.percent"
                  [height]="10"
                  tone="neutral"
                  [ariaLabel]="step.label"
                />
              }
            </div>
          </div>
        }
      </section>
      <div class="narrow">
        <section class="vw-pane box">
          <h2>How guest uploads work</h2>
          @for (rule of rules; track rule.title) {
            <div class="rule">
              <span class="number">{{ $index + 1 }}</span>
              <span
                ><b>{{ rule.title }}</b> {{ rule.detail }}</span
              >
            </div>
          }
          <div class="vw-hint">
            Set by your {{ booking.packageName }} package.
            <a routerLink="../package">See package</a>
          </div>
        </section>
        <section class="vw-pane box">
          <h2>Album timeline</h2>
          <div class="rule">
            <span class="dot"></span>
            <span>
              <b>On the day</b><br /><span class="vw-hint">Photos appear as guests share them</span>
            </span>
          </div>
          <div class="rule">
            <span class="dot hollow"></span>
            <span>
              <b>After</b><br />
              <span class="vw-hint">Download everything before [retention end date]</span>
            </span>
          </div>
        </section>
      </div>
    </div>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .stats {
        display: grid;
        gap: 12px;
        grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      }

      .funnel {
        padding: 18px 22px;
      }

      .funnel-row {
        align-items: center;
        border-bottom: 1px solid rgb(48 59 45 / 0.08);
        display: grid;
        font-size: 14px;
        gap: 14px;
        grid-template-columns: 200px 90px minmax(0, 1fr);
        padding: 10px 0;
      }

      .count {
        font-size: 26px;
        font-weight: 600;
      }

      .dim {
        color: var(--v-text-subtle);
      }

      .pending {
        font-style: italic;
      }

      .box {
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 20px 22px;
      }

      .rule {
        color: var(--v-text-muted);
        display: flex;
        font-size: 13px;
        gap: 12px;
        line-height: 1.45;
      }

      .rule b {
        color: var(--v-text);
      }

      .dot {
        background: var(--v-primary);
        border-radius: 6px;
        flex: none;
        height: 12px;
        margin-top: 4px;
        width: 12px;
      }

      .dot.hollow {
        background: none;
        border: 2px solid var(--v-primary);
        box-sizing: border-box;
      }
    `,
  ],
})
export class CoupleUploadsComponent {
  // SAMPLE: load the selected event's booking and upload summary.
  protected readonly booking = SAMPLE_BOOKINGS[1];
  protected readonly uploads = SAMPLE_UPLOADS;

  protected readonly funnel: FunnelStep[] = [
    {
      label: 'Expected attendance',
      value: String(this.booking.expectedAttendance),
      sub: 'From your booking request',
      percent: this.percentOfCapacity(this.booking.expectedAttendance),
    },
    { label: 'RSVP', value: '—', sub: 'Optional, coming later', percent: 0 },
    {
      label: 'Joined on Vowed',
      value: String(this.uploads.guestsJoined),
      sub: 'Entered their name',
      percent: this.percentOfCapacity(this.uploads.guestsJoined),
    },
    {
      label: 'Contributing guests',
      value: String(this.uploads.contributingGuests),
      sub: 'Shared at least one photo',
      percent: this.percentOfCapacity(this.uploads.contributingGuests),
    },
    {
      label: 'Photos shared',
      value: this.uploads.photosShared.toLocaleString(),
      sub: `≈ ${Math.round(this.uploads.photosShared / this.uploads.contributingGuests)} per contributor`,
      percent: 0,
    },
  ];

  protected readonly rules = [
    {
      title: `Up to ${this.booking.guestCapacity} guests`,
      detail: 'can join this event’s album with their name.',
    },
    {
      title: `${this.booking.photosPerGuest} photos each`,
      detail: 'Guests see “photos left” on the camera.',
    },
    { title: 'No sign-up for guests', detail: 'They scan your QR code and start.' },
  ];

  protected percentOfCapacity(count: number): number {
    return (count / this.booking.guestCapacity) * 100;
  }
}
