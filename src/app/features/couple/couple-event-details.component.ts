import { DatePipe } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  linkedSignal,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import {
  COUPLE_EVENT_ERROR_MESSAGES,
  CoupleEventService,
  type CoupleEvent,
  type CoupleEventError,
  type EventSetup,
} from './couple-event.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { isEditable, sameValues } from './event-setup';

type Details = Pick<
  EventSetup,
  'brideName' | 'groomName' | 'startTime' | 'venueName' | 'venueAddress' | 'city'
>;

const NO_DETAILS: Details = {
  brideName: '',
  groomName: '',
  startTime: '',
  venueName: '',
  venueAddress: '',
  city: '',
};

/** Who, when and where. The wording and look of the invitation have their own page. */
@Component({
  selector: 'app-couple-event-details',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, DatePipe, FormsModule, RouterLink],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Event details</h1>
      </div>
    </div>
    <app-couple-event-state />

    @if (store.selected(); as event) {
      <div class="cols">
        <form class="vw-pane box wide" novalidate (submit)="$event.preventDefault(); save(event)">
          <fieldset class="fields" [disabled]="!editable(event) || saving()">
            <h2>The couple</h2>
            <div class="pair">
              <label class="vw-field">
                Bride's name
                <input
                  class="vw-input"
                  name="brideName"
                  maxlength="40"
                  [ngModel]="draft().brideName"
                  (ngModelChange)="change({ brideName: $event })"
                />
              </label>
              <label class="vw-field">
                Groom's name
                <input
                  class="vw-input"
                  name="groomName"
                  maxlength="40"
                  [ngModel]="draft().groomName"
                  (ngModelChange)="change({ groomName: $event })"
                />
              </label>
            </div>
            <h2>Time and venue</h2>
            <label class="vw-field">
              Start time
              <input
                class="vw-input"
                name="startTime"
                type="time"
                [ngModel]="draft().startTime"
                (ngModelChange)="change({ startTime: $event })"
              />
            </label>
            <label class="vw-field">
              Venue
              <input
                class="vw-input"
                name="venueName"
                maxlength="120"
                [ngModel]="draft().venueName"
                (ngModelChange)="change({ venueName: $event })"
              />
            </label>
            <label class="vw-field">
              Address (optional)
              <input
                class="vw-input"
                name="venueAddress"
                maxlength="300"
                [ngModel]="draft().venueAddress"
                (ngModelChange)="change({ venueAddress: $event })"
              />
            </label>
            <label class="vw-field">
              City (optional)
              <input
                class="vw-input"
                name="city"
                maxlength="60"
                [ngModel]="draft().city"
                (ngModelChange)="change({ city: $event })"
              />
            </label>
          </fieldset>
          @if (missing()) {
            <p class="problem" role="alert">
              A published invitation needs both names, the start time and the venue.
            </p>
          }
          @if (error(); as kind) {
            <p class="problem" role="alert">{{ messages[kind] }}</p>
          }
          @if (editable(event)) {
            <div class="actions">
              <button
                type="submit"
                class="vw-btn vw-btn--primary"
                [disabled]="saving() || !dirty()"
              >
                {{ saving() ? 'Saving…' : 'Save details' }}
              </button>
            </div>
            <p class="vw-hint" role="status">
              @if (dirty()) {
                You have unsaved changes.
              } @else if (saved()) {
                Saved.
                @if (event.slug) {
                  Guests see the new details on the same link.
                }
              }
            </p>
          }
        </form>

        <div class="narrow">
          <section class="vw-pane box" aria-labelledby="date-title">
            <h2 id="date-title">Date and package</h2>
            <dl class="facts">
              <div>
                <dt>Wedding date</dt>
                <dd>{{ event.eventDate | date: 'EEE, d MMM y' }}</dd>
              </div>
              <div>
                <dt>Booked as</dt>
                <dd>{{ event.eventName }}</dd>
              </div>
              <div>
                <dt>Package</dt>
                <dd>{{ event.packageName }}</dd>
              </div>
            </dl>
            <a routerLink="../package">See package</a>
          </section>
          <p class="vw-pane note">Contact Dua Dara to change the wedding date or package.</p>
          <a class="vw-btn vw-btn--line" routerLink="../invitation">Next: invitation</a>
        </div>
      </div>
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .fields {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      p {
        margin: 0;
      }

      a:not(.vw-btn) {
        color: var(--v-primary);
        font-size: 13px;
        font-weight: 600;
      }
    `,
  ],
})
export class CoupleEventDetailsComponent {
  private readonly service = inject(CoupleEventService);
  protected readonly store = inject(CoupleEventStore);

  // Compared by value, so reloading the same event keeps what the couple is typing.
  private readonly stored = computed(() => toDetails(this.store.selected()), { equal: sameValues });
  protected readonly draft = linkedSignal<Details>(() => this.stored());
  protected readonly dirty = computed(() => !sameValues(this.draft(), this.stored()));
  protected readonly saving = signal(false);
  protected readonly saved = signal(false);
  protected readonly missing = signal(false);
  protected readonly error = signal<CoupleEventError | null>(null);
  protected readonly messages = COUPLE_EVENT_ERROR_MESSAGES;
  protected readonly editable = isEditable;

  protected change(changes: Partial<Details>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  protected async save(event: CoupleEvent): Promise<void> {
    if (this.saving() || !this.dirty()) {
      return;
    }
    const { brideName, groomName, startTime, venueName } = this.draft();
    this.error.set(null);
    this.missing.set(
      !!event.slug && ![brideName, groomName, startTime, venueName].every((text) => text.trim()),
    );
    if (this.missing()) {
      return;
    }
    this.saving.set(true);
    const result = await this.service.save(event.id, this.draft());
    this.saving.set(false);
    if (result.ok) {
      this.store.replace(result.value);
      this.draft.set(this.stored());
      this.saved.set(true);
    } else {
      this.error.set(result.error);
    }
  }
}

function toDetails(event: CoupleEvent | null): Details {
  if (!event) {
    return NO_DETAILS;
  }
  const { brideName, groomName, startTime, venueName, venueAddress, city } = event;
  return { brideName, groomName, startTime, venueName, venueAddress, city };
}
