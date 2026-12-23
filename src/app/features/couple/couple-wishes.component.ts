import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import {
  COUPLE_EVENT_ERROR_MESSAGES,
  CoupleEventService,
  type CoupleEventError,
  type GuestWish,
} from './couple-event.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** Written wishes and doa from guests of the selected event, newest first. */
@Component({
  selector: 'app-couple-wishes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, DatePipe],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Guest wishes</h1>
      </div>
    </div>
    <app-couple-event-state />

    @if (openEventId()) {
      @if (wishes().length) {
        <ul class="wishes">
          @for (wish of wishes(); track wish.id) {
            <li class="vw-pane wish">
              <blockquote class="vw-serif">“{{ wish.message }}”</blockquote>
              <div class="row">
                <b>{{ wish.guestName }}</b>
                <span class="vw-hint">{{ wish.sentAt | date: 'd MMM y, h:mm a' }}</span>
              </div>
            </li>
          }
        </ul>
      }
      @if (loading()) {
        <p class="vw-hint" role="status">Loading wishes…</p>
      } @else if (error(); as kind) {
        <div class="vw-pane note" role="alert">
          {{ messages[kind] }}
          <button type="button" class="vw-btn vw-btn--line" (click)="loadMore()">Try again</button>
        </div>
      } @else if (!wishes().length) {
        <p class="vw-pane note">
          No wishes yet. They appear here after you publish and guests write them.
        </p>
      } @else if (hasMore()) {
        <button type="button" class="vw-btn vw-btn--line more" (click)="loadMore()">
          Show more wishes
        </button>
      }
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .wishes {
        columns: 2 320px;
        column-gap: 16px;
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .wish {
        break-inside: avoid;
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin-block-end: 16px;
        overflow-wrap: anywhere;
        padding: 20px 22px;
      }

      blockquote {
        font-size: 21px;
        line-height: 1.35;
        margin: 0;
        white-space: pre-line;
      }

      .row {
        font-size: 14px;
      }

      .note {
        margin: 0;
      }

      .more {
        align-self: center;
      }
    `,
  ],
})
export class CoupleWishesComponent {
  private readonly service = inject(CoupleEventService);
  private readonly store = inject(CoupleEventStore);

  /** Null once the album period has ended, because the wishes end with it. */
  protected readonly openEventId = computed(() => {
    const event = this.store.selected();
    return event && event.stage !== 'ended' ? event.id : null;
  });
  protected readonly wishes = signal<readonly GuestWish[]>([]);
  protected readonly hasMore = signal(false);
  protected readonly loading = signal(false);
  protected readonly error = signal<CoupleEventError | null>(null);
  protected readonly messages = COUPLE_EVENT_ERROR_MESSAGES;

  constructor() {
    effect(() => {
      if (this.openEventId()) {
        untracked(() => {
          this.wishes.set([]);
          void this.loadMore();
        });
      }
    });
  }

  protected async loadMore(): Promise<void> {
    const eventId = this.openEventId();
    if (!eventId) {
      return;
    }
    this.error.set(null);
    this.loading.set(true);
    const result = await this.service.listWishes(eventId, this.wishes().at(-1));
    if (eventId !== this.openEventId()) {
      return; // Another event was loaded meanwhile.
    }
    this.loading.set(false);
    if (result.ok) {
      this.wishes.update((wishes) => [...wishes, ...result.value.wishes]);
      this.hasMore.set(result.value.hasMore);
    } else {
      this.error.set(result.error);
    }
  }
}
