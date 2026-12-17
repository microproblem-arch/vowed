import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { coupleNames, eventDate } from '../../core/models/wedding-event.model';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { BOOKING_STATUS_CHIP } from '../admin/admin-sample';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { SAMPLE_COUPLE_EVENTS, SELECTED_EVENT } from './couple-sample';

/** The events on the customer's account, such as a nikah, sanding and tandang. */
@Component({
  selector: 'app-couple-events',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink, SampleBadgeComponent, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Your account</div>
        <h1>My events</h1>
      </div>
      <a class="vw-btn vw-btn--primary" routerLink="../package/request">Request another event</a>
    </div>
    <app-sample-badge label="Sample data" class="start" />

    <ul class="events">
      @for (item of events; track item.event.id) {
        <li class="vw-pane event" [attr.data-wedding-theme]="item.event.theme">
          <div class="band" aria-hidden="true"></div>
          <div class="body">
            <div class="row">
              <span class="vw-eyebrow">{{ item.booking.eventName }}</span>
              <app-status-chip
                [kind]="chip[item.booking.status].kind"
                [label]="chip[item.booking.status].label"
              />
            </div>
            <h2 class="vw-serif names">{{ names(item.event) }}</h2>
            <p class="muted">
              {{ date(item.event) | date: 'EEEE, d MMMM y' }} · {{ item.event.venueName }}
            </p>
            <p class="vw-hint">
              {{ item.booking.packageName }} package · up to {{ item.booking.guestCapacity }}
              guests
            </p>
            @if (item === selected) {
              <span class="selected">Selected event</span>
            }
          </div>
        </li>
      }
    </ul>
    <p class="vw-hint">Switching between events arrives with the events backend.</p>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .start {
        align-self: flex-start;
      }

      .events {
        display: grid;
        gap: 16px;
        grid-template-columns: repeat(auto-fill, minmax(300px, 1fr));
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .event {
        overflow: hidden;
      }

      .band {
        background: var(--w-bg);
        block-size: 10px;
      }

      .body {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 18px 20px 20px;
      }

      .names {
        font-size: 30px;
        font-weight: 500;
      }

      p {
        margin: 0;
      }

      .selected {
        align-self: flex-start;
        background: var(--v-primary);
        border-radius: 999px;
        color: var(--v-on-primary);
        font-size: 12px;
        font-weight: 600;
        margin-block-start: 8px;
        padding: 4px 10px;
      }
    `,
  ],
})
export class CoupleEventsComponent {
  protected readonly events = SAMPLE_COUPLE_EVENTS;
  protected readonly selected = SELECTED_EVENT;
  protected readonly chip = BOOKING_STATUS_CHIP;
  protected readonly names = coupleNames;
  protected readonly date = eventDate;
}
