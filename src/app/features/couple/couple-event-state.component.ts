import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { COUPLE_EVENT_ERROR_MESSAGES } from './couple-event.service';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** Why an event page has nothing to show, or why its event cannot be changed. */
@Component({
  selector: 'app-couple-event-state',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink],
  template: `
    @if (store.selected(); as event) {
      @if (event.stage === 'cancelled') {
        <p class="vw-pane note">
          This event was cancelled. Guests cannot open its invitation, and it cannot be changed.
        </p>
      } @else if (event.stage === 'ended') {
        <p class="vw-pane note">
          This event ended on {{ event.retentionEndsOn | date: 'd MMMM y' }}. Its invitation and
          album are closed.
        </p>
      }
    } @else if (store.loading()) {
      <p class="vw-hint" role="status">Loading your events…</p>
    } @else if (store.error(); as error) {
      <div class="vw-pane note" role="alert">
        <p>{{ messages[error] }}</p>
        <button type="button" class="vw-btn vw-btn--line" (click)="store.load()">Try again</button>
      </div>
    } @else {
      <div class="vw-pane note">
        <p>
          You have no events yet. Your event appears here after Dua Dara approves your booking and
          you pay for it.
        </p>
        <div class="actions">
          <a class="vw-btn vw-btn--primary" routerLink="/couple/bookings/new">Book an event</a>
          <a class="vw-btn vw-btn--line" routerLink="/couple/bookings">See your bookings</a>
        </div>
      </div>
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      p {
        margin: 0;
      }

      p + .vw-btn,
      .actions {
        margin-block-start: 12px;
      }
    `,
  ],
})
export class CoupleEventStateComponent {
  protected readonly store = inject(CoupleEventStore);
  protected readonly messages = COUPLE_EVENT_ERROR_MESSAGES;
}
