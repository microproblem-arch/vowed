import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SAMPLE_BOOKINGS } from '../../core/data/sample-bookings';
import { EventBooking, isLocked } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { LockBannerComponent } from '../../shared/ui/lock-banner.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/**
 * The selected event's package. Couples see guests, photos and months, never storage, and there
 * is deliberately no upgrade, top-up or "more storage" action.
 */
@Component({
  selector: 'app-couple-package',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    IconComponent,
    LockBannerComponent,
    RouterLink,
    SampleBadgeComponent,
    StatusChipComponent,
  ],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event · package</div>
        <h1>Your package</h1>
      </div>
      <div class="chips">
        <app-status-chip kind="live" />
        @if (locked()) {
          <app-status-chip kind="locked" />
        }
      </div>
    </div>
    <div class="cols">
      <div class="wide">
        <section class="vw-pane hero">
          <div class="row">
            <div>
              <div class="vw-eyebrow">[Event] · {{ current().eventName }}</div>
              <div class="package-name vw-serif">{{ current().packageName }}</div>
            </div>
            <app-sample-badge label="Sample package" />
          </div>
          <div class="tiles">
            <div class="vw-tile">
              <div class="vw-hint">Guests who can join</div>
              <div class="value vw-serif">Up to {{ current().guestCapacity }}</div>
              <div class="vw-hint">your estimate: {{ current().expectedAttendance }}</div>
            </div>
            <div class="vw-tile">
              <div class="vw-hint">Photos per guest</div>
              <div class="value vw-serif">{{ current().photosPerGuest }}</div>
              <div class="vw-hint">shown as “photos left”</div>
            </div>
            <div class="vw-tile">
              <div class="vw-hint">Album kept</div>
              <div class="value vw-serif">{{ current().retentionMonths }} months</div>
              <div class="vw-hint">until [date]</div>
            </div>
          </div>
          @if (locked()) {
            <app-lock-banner title="Your package is locked for this event">
              It was fixed when you published on {{ current().publishedAt }}, so your guests get
              exactly what you booked. Packages can’t be upgraded or changed while the event is
              running.
            </app-lock-banner>
          }
        </section>
        <section class="vw-pane included">
          <h2>Included with this event</h2>
          <ul>
            @for (feature of included; track feature) {
              <li><app-icon name="check" [size]="18" [stroke]="2.4" />{{ feature }}</li>
            }
          </ul>
        </section>
      </div>
      <div class="narrow">
        <section class="vw-pane bookings">
          <div class="row">
            <h2>Your bookings</h2>
            <app-sample-badge />
          </div>
          @for (booking of bookings; track booking.id) {
            <article class="booking" [class.selected]="booking.id === current().id">
              <div class="row">
                <b>[Event] · {{ booking.eventName }}</b>
                <span class="chips">
                  @switch (booking.status) {
                    @case ('published') {
                      <app-status-chip kind="live" /><app-status-chip kind="locked" />
                    }
                    @case ('completed') {
                      <app-status-chip kind="completed" />
                    }
                    @default {
                      <app-status-chip kind="draft" />
                    }
                  }
                </span>
              </div>
              <div class="muted small">
                {{ booking.packageName }} · up to {{ booking.guestCapacity }} guests
              </div>
              <div class="vw-hint">{{ hint(booking) }}</div>
            </article>
          }
          <a routerLink="request" class="vw-btn vw-btn--line">
            <app-icon name="plus" [size]="18" />Request a new event booking
          </a>
        </section>
        <div class="vw-pane note">
          Each booking is separate. Guest capacity and photos can’t be moved from one event to
          another.
        </div>
      </div>
    </div>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .chips {
        display: flex;
        flex-wrap: wrap;
        gap: 6px;
      }

      .hero {
        display: flex;
        flex-direction: column;
        gap: 18px;
        padding: 26px;
      }

      .package-name {
        font-size: 48px;
        font-weight: 500;
        line-height: 1.05;
      }

      .tiles {
        display: grid;
        gap: 10px;
        grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
      }

      .value {
        font-size: 28px;
        font-weight: 600;
        line-height: 1.15;
      }

      .included {
        padding: 22px 24px;
      }

      ul {
        column-gap: 20px;
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
        list-style: none;
        margin: 8px 0 0;
        padding: 0;
      }

      li {
        align-items: center;
        display: flex;
        font-size: 14px;
        gap: 10px;
        padding: 7px 0;
      }

      li app-icon {
        color: var(--v-primary);
      }

      .bookings {
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 20px;
      }

      .booking {
        background: rgb(255 253 248 / 0.6);
        border: 1px solid rgb(48 59 45 / 0.12);
        border-radius: 14px;
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 14px;
      }

      .booking.selected {
        background: var(--v-surface);
        border: 2px solid var(--v-primary);
      }

      .small {
        font-size: 13px;
      }
    `,
  ],
})
export class CouplePackageComponent {
  // SAMPLE: load the couple's bookings. RLS must limit them to the couple's own customer record.
  protected readonly bookings = SAMPLE_BOOKINGS;
  protected readonly current = signal(SAMPLE_BOOKINGS[1]);
  protected readonly locked = computed(() => isLocked(this.current()));
  protected readonly included = [
    'Digital invitation & QR code',
    'Guest camera with 8 photo styles',
    'Glasshouse, Rose and Ivory themes',
    'Guest wishes',
    'Private guest album',
    'Album download',
  ];

  protected hint(booking: EventBooking): string {
    if (booking.id === this.current().id) {
      return 'Selected event';
    }
    if (booking.status === 'completed') {
      return 'Album download ended [date]';
    }
    if (booking.status === 'draft') {
      return 'Not published yet. Ask Dua Dara before publishing if anything needs to change.';
    }
    return '';
  }
}
