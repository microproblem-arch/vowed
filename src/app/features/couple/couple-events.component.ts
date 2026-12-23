import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { EVENT_STAGE } from '../events/event-feedback';
import type { CoupleEvent } from './couple-event.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { eventTitle, setupSteps } from './event-setup';

/** The paid events on the customer's account, such as a nikah, sanding and tandang. */
@Component({
  selector: 'app-couple-events',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, DatePipe, RouterLink, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Your account</div>
        <h1>My events</h1>
      </div>
      <a class="vw-btn vw-btn--line" routerLink="/couple/bookings/new">Book another event</a>
    </div>

    @if (store.events().length) {
      <ul class="events">
        @for (event of store.events(); track event.id) {
          <li class="vw-pane event" [attr.data-wedding-theme]="event.theme">
            <div class="band" aria-hidden="true"></div>
            <div class="body">
              <div class="row">
                <span class="vw-eyebrow">{{ event.eventName }}</span>
                <app-status-chip
                  [kind]="stages[event.stage].kind"
                  [label]="stages[event.stage].label"
                />
              </div>
              <h2 class="vw-serif names">{{ title(event) }}</h2>
              <p class="muted">
                {{ event.eventDate | date: 'EEEE, d MMMM y' }}
                @if (event.venueName) {
                  · {{ event.venueName }}
                }
              </p>
              <p class="vw-hint">{{ event.packageName }} package</p>
              @if (event.stage === 'draft') {
                <p class="vw-hint">Setup: {{ progress(event) }}</p>
              } @else if (event.stage === 'published') {
                <p class="vw-hint">
                  Guests can share until {{ event.uploadsEndOn | date: 'd MMM y' }}. Album kept
                  until {{ event.retentionEndsOn | date: 'd MMM y' }}.
                </p>
              }
              <button
                type="button"
                class="vw-btn open"
                [class.vw-btn--primary]="event.stage === 'draft' || event.stage === 'published'"
                [class.vw-btn--line]="event.stage === 'ended' || event.stage === 'cancelled'"
                (click)="open(event)"
              >
                {{ event.stage === 'draft' ? 'Continue setup' : 'Open event' }}
              </button>
            </div>
          </li>
        }
      </ul>
    } @else {
      <app-couple-event-state />
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .events {
        display: grid;
        gap: 16px;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 300px), 1fr));
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .event {
        overflow: hidden;
      }

      .band {
        background: var(--w-bg, var(--v-secondary));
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
        overflow-wrap: anywhere;
      }

      p {
        margin: 0;
      }

      .open {
        align-self: flex-start;
        margin-block-start: 8px;
      }
    `,
  ],
})
export class CoupleEventsComponent {
  private readonly router = inject(Router);
  protected readonly store = inject(CoupleEventStore);
  protected readonly stages = EVENT_STAGE;
  protected readonly title = eventTitle;

  constructor() {
    // A payment or Dua Dara may have added or changed an event since the portal was opened.
    void this.store.load();
  }

  protected progress(event: CoupleEvent): string {
    const steps = setupSteps(event);
    return `${steps.filter((step) => step.done).length} of ${steps.length} steps done`;
  }

  protected open(event: CoupleEvent): void {
    this.store.choose(event.id);
    void this.router.navigateByUrl('/couple/dashboard');
  }
}
