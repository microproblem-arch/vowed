import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { eventDate } from '../../core/models/wedding-event.model';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { SELECTED_EVENT } from './couple-sample';

/** The selected event's details, shown read-only until editing is connected. */
@Component({
  selector: 'app-couple-event-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Event details</h1>
      </div>
      <app-sample-badge label="Sample data · read only" />
    </div>

    <div class="cols">
      <section class="vw-pane box wide" aria-labelledby="couple-title">
        <h2 id="couple-title">The couple</h2>
        <div class="pair">
          <label class="vw-field">
            Bride
            <input class="vw-input" [value]="event.bride" disabled />
          </label>
          <label class="vw-field">
            Groom
            <input class="vw-input" [value]="event.groom" disabled />
          </label>
        </div>
        <h2>Date and venue</h2>
        <div class="pair">
          <label class="vw-field">
            Wedding date
            <input class="vw-input" [value]="date | date: 'EEEE, d MMMM y'" disabled />
          </label>
          <label class="vw-field">
            Start time
            <input class="vw-input" [value]="event.startTime" disabled />
          </label>
        </div>
        <label class="vw-field">
          Venue
          <input class="vw-input" [value]="event.venueName" disabled />
        </label>
        <label class="vw-field">
          Address
          <input class="vw-input" [value]="event.venueAddress" disabled />
        </label>
      </section>

      <div class="narrow">
        <section class="vw-pane box" aria-labelledby="guests-title">
          <h2 id="guests-title">Guests</h2>
          <dl>
            <div>
              <dt>Guest capacity</dt>
              <dd>Up to {{ booking.guestCapacity }}</dd>
            </div>
            <div>
              <dt>Photos per guest</dt>
              <dd>{{ booking.photosPerGuest }}</dd>
            </div>
            <div>
              <dt>Package</dt>
              <dd>{{ booking.packageName }}</dd>
            </div>
          </dl>
          <a routerLink="../package">See package</a>
        </section>
        <p class="vw-pane note">
          Editing event details is not connected yet. Contact Dua Dara to change your date or venue.
        </p>
      </div>
    </div>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .box {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 20px 22px;
      }

      .pair {
        display: grid;
        gap: 12px;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      }

      dl {
        display: grid;
        gap: 10px;
        margin: 0;
      }

      dl div {
        display: flex;
        font-size: 14px;
        justify-content: space-between;
      }

      dt {
        color: var(--v-text-muted);
      }

      dd {
        font-weight: 600;
        margin: 0;
      }

      a:not(.vw-btn) {
        color: var(--v-primary);
        font-size: 13px;
        font-weight: 600;
      }

      .note {
        margin: 0;
      }
    `,
  ],
})
export class CoupleEventDetailsComponent {
  protected readonly event = SELECTED_EVENT.event;
  protected readonly booking = SELECTED_EVENT.booking;
  protected readonly date = eventDate(this.event);
}
