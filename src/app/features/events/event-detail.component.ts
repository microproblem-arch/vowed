import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { takeUntilDestroyed } from '@angular/core/rxjs-interop';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { todayInMalaysia } from '../../core/business-date';
import { formatRm } from '../../core/models/booking.model';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import type { AddonLine } from '../addons/addon-validation';
import { BookingService } from '../bookings/booking.service';
import { FEATURE_LABELS, formatPrintedInvitations } from '../packages/package-feedback';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { EventCancelFormComponent } from './event-cancel-form.component';
import { EventDateFormComponent } from './event-date-form.component';
import { EventDetailsFormComponent } from './event-details-form.component';
import { EventErrorComponent } from './event-error.component';
import { EventExtensionFormComponent } from './event-extension-form.component';
import { EVENT_STAGE } from './event-feedback';
import type { EventChange } from './event-form.component';
import { EventHistoryComponent } from './event-history.component';
import { EventPaymentFormComponent } from './event-payment-form.component';
import { EventUpgradeFormComponent } from './event-upgrade-form.component';
import {
  EventService,
  type AdminEvent,
  type EventErrorKind,
  type EventPurchase,
  type HistoryEntry,
} from './event.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: EventErrorKind }
  | {
      status: 'ready';
      event: AdminEvent;
      /** Null when loading them failed. */
      purchases: EventPurchase[] | null;
      history: HistoryEntry[] | null;
      /** Null for an event without a booking, or when loading it failed. */
      bookingReference: string | null;
      /** What the customer ordered with the booking. */
      addons: AddonLine[] | null;
    };

type Task = 'details' | 'date' | 'extend' | 'upgrade' | 'payment' | 'cancel';

const NOTE_MAX_LENGTH = 500;

/** Everything about one paid event, and every change that an Admin can make to it. */
@Component({
  selector: 'app-event-detail',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    DatePipe,
    EventCancelFormComponent,
    EventDateFormComponent,
    EventDetailsFormComponent,
    EventErrorComponent,
    EventExtensionFormComponent,
    EventHistoryComponent,
    EventPaymentFormComponent,
    EventUpgradeFormComponent,
    FormsModule,
    RouterLink,
    StatusChipComponent,
  ],
  template: `
    @let current = state();
    <div class="head">
      <div>
        <div class="crumbs">Admin / Events</div>
        <h1>{{ current.status === 'ready' ? current.event.eventName : 'Event' }}</h1>
        @if (current.status === 'ready' && current.bookingReference) {
          <div class="muted">
            Booking reference <b class="vw-reference">{{ current.bookingReference }}</b>
          </div>
        }
      </div>
      <a routerLink="/admin/events" class="vw-btn vw-btn--line">All events</a>
    </div>
    @if (notice()) {
      <p class="vw-card info" role="status">{{ notice() }}</p>
    }
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading event…</p>
    } @else if (current.status === 'error') {
      <app-event-error
        title="Event could not be loaded"
        [error]="current.error"
        (reload)="load()"
      />
    } @else {
      @let event = current.event;
      <section class="vw-card box">
        <div class="row">
          <div>
            <b>{{ event.customerName }}</b>
            <div class="vw-hint">{{ event.customerEmail }}</div>
          </div>
          <div class="actions links">
            <app-status-chip
              [kind]="stages[event.stage].kind"
              [label]="stages[event.stage].label"
            />
            <a [routerLink]="['/admin/customers', event.customerId]">Customer</a>
            @if (event.bookingRequestId) {
              <a [routerLink]="['/admin/bookings', event.bookingRequestId]">Booking</a>
            }
            @if (event.replacesEventId) {
              <a [routerLink]="['/admin/events', event.replacesEventId]">Event it replaces</a>
            }
            @if (event.replacedByEventId) {
              <a [routerLink]="['/admin/events', event.replacedByEventId]">Replaced by</a>
            }
          </div>
        </div>
        @if (!event.customerIsActive) {
          <p class="problem">
            This customer is deactivated. They cannot log in or pay for an upgrade. Guests still
            have access.
          </p>
        }
        @if (event.stage === 'ended') {
          <p class="muted">
            The album's deadline has passed, so guests and the couple have no access. Extend the
            event to open it again.
          </p>
        }
        @if (!task() && event.stage !== 'cancelled') {
          <div class="actions">
            @if (event.stage !== 'ended') {
              <button type="button" class="vw-btn vw-btn--line" (click)="start('details')">
                Correct details
              </button>
              <button type="button" class="vw-btn vw-btn--line" (click)="start('date')">
                Move date
              </button>
              @if (event.customerIsActive) {
                <button type="button" class="vw-btn vw-btn--line" (click)="start('upgrade')">
                  Upgrade package
                </button>
              }
            }
            <button type="button" class="vw-btn vw-btn--line" (click)="start('extend')">
              Extend
            </button>
            @if (event.stage !== 'ended') {
              <button type="button" class="vw-btn vw-btn--line" (click)="start('cancel')">
                Cancel event
              </button>
            }
          </div>
        }
      </section>
      @if (error(); as failure) {
        <app-event-error title="Change not saved" [error]="failure" (reload)="load()" />
      }
      @switch (task()) {
        @case ('details') {
          <app-event-details-form
            [event]="event"
            [saving]="saving()"
            (changed)="save($event)"
            (closed)="stop()"
          />
        }
        @case ('date') {
          <app-event-date-form
            [event]="event"
            [saving]="saving()"
            (changed)="save($event)"
            (closed)="stop()"
          />
        }
        @case ('extend') {
          <app-event-extension-form
            [event]="event"
            [saving]="saving()"
            (changed)="save($event)"
            (closed)="stop()"
          />
        }
        @case ('upgrade') {
          <app-event-upgrade-form
            [event]="event"
            [saving]="saving()"
            (changed)="save($event)"
            (closed)="stop()"
          />
        }
        @case ('payment') {
          <app-event-payment-form
            [purchase]="correcting()!"
            [saving]="saving()"
            (changed)="save($event)"
            (closed)="stop()"
          />
        }
        @case ('cancel') {
          <app-event-cancel-form
            [event]="event"
            [saving]="saving()"
            (changed)="save($event)"
            (closed)="stop()"
          />
        }
      }
      <div class="cols">
        <section class="vw-card box half">
          <h2>Wedding</h2>
          <dl>
            <div>
              <dt>Wedding date</dt>
              <dd>{{ event.eventDate | date: 'EEEE, d MMMM y' }}</dd>
            </div>
            <div>
              <dt>Start time</dt>
              <dd>{{ event.startTime?.slice(0, 5) ?? 'Not set by the couple' }}</dd>
            </div>
            <div>
              <dt>Venue</dt>
              <dd>{{ event.venueName || 'Not set' }}</dd>
            </div>
            <div>
              <dt>Couple</dt>
              <dd>{{ coupleNames(event) || 'Not set by the couple' }}</dd>
            </div>
            <div>
              <dt>Expected attendance</dt>
              <dd>{{ event.expectedAttendance.toLocaleString() }} guests, for guidance only</dd>
            </div>
            <div>
              <dt>Invitation</dt>
              <dd>
                @if (event.slug && event.stage === 'published') {
                  <a [routerLink]="['/e', event.slug]" target="_blank">Open invitation</a>
                } @else {
                  {{ event.slug ? 'No longer open' : 'Not published' }}
                }
              </dd>
            </div>
          </dl>
        </section>
        <section class="vw-card box half">
          <h2>What this event includes</h2>
          <dl>
            <div>
              <dt>Package</dt>
              <dd>{{ event.packageName }}</dd>
            </div>
            <div>
              <dt>Printed invitations</dt>
              <dd>{{ formatPrintedInvitations(event.printedInvitations) }}</dd>
            </div>
            <div>
              <dt>Guest uploads end</dt>
              <dd>
                {{ event.uploadsEndOn | date: 'd MMM y' }}
                @if (event.uploadsEndOn < today) {
                  · ended
                }
              </dd>
            </div>
            <div>
              <dt>Album kept until</dt>
              <dd>
                {{ event.retentionEndsOn | date: 'd MMM y' }}
                @if (event.retentionEndsOn < today) {
                  · ended
                }
              </dd>
            </div>
            <div>
              <dt>Features</dt>
              <dd>{{ featureNames(event) }}</dd>
            </div>
          </dl>
          <span class="vw-hint">
            Belongs to this event only. Editing the package on the Packages page does not affect it.
          </span>
        </section>
      </div>
      @if (current.addons === null) {
        <p class="vw-card info">Add-ons could not be loaded. Reload the page to see them.</p>
      } @else if (current.addons.length) {
        <section class="vw-card box">
          <h2>Add-ons to deliver</h2>
          <dl class="deliver">
            @for (line of current.addons; track line.addonId) {
              <div>
                <dt>{{ line.name }}</dt>
                <dd>× {{ line.quantity.toLocaleString() }}</dd>
              </div>
            }
          </dl>
        </section>
      }
      <section class="vw-card table-card">
        <div class="row table-title">
          <h2>Purchases</h2>
          @if (current.purchases; as purchases) {
            <span class="muted small">Total {{ formatRm(total(purchases)) }}</span>
          }
        </div>
        @if (event.replacedByEventId) {
          <p class="vw-hint">
            This payment moved to the event that replaces it, so it does not count as revenue here.
          </p>
        }
        @if (current.purchases; as purchases) {
          <div class="scroll">
            <table class="vw-table">
              <thead>
                <tr>
                  <th scope="col">Paid on</th>
                  <th scope="col">For</th>
                  <th scope="col">Amount</th>
                  <th scope="col">Reference</th>
                  <th scope="col">Confirmed</th>
                  <th scope="col"><span class="vw-visually-hidden">Actions</span></th>
                </tr>
              </thead>
              <tbody>
                @for (item of purchases; track item.id) {
                  <tr>
                    <td>{{ item.purchasedOn | date: 'd MMM y' }}</td>
                    <td>
                      {{ item.kind === 'upgrade' ? 'Upgrade to' : '' }} {{ item.packageName }}
                    </td>
                    <td>{{ formatRm(item.amountSen) }}</td>
                    <td class="reference">{{ item.reference }}</td>
                    <td>
                      {{ item.isOnline ? 'Online' : 'Manually' }}
                      @if (item.isSimulated) {
                        <div class="vw-hint">Simulated, not revenue</div>
                      }
                    </td>
                    <td>
                      @if (!item.isSimulated && !task()) {
                        <button
                          type="button"
                          class="vw-btn vw-btn--line"
                          [attr.aria-label]="'Correct payment ' + item.reference"
                          (click)="correctPayment(item)"
                        >
                          Correct
                        </button>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        } @else {
          <p class="problem">Purchases could not be loaded. Reload the page to see them.</p>
        }
      </section>
      <section class="vw-card box">
        <div class="row">
          <h2>Storage</h2>
          <span class="admin-only">Admin only</span>
        </div>
        <p>
          <b>{{ event.storageGb }} GB</b> allocated. Raise it with <b>Extend</b> or an upgrade.
        </p>
        <form class="note-form" novalidate (submit)="saveNote($event, event)">
          <label class="vw-field">
            Internal note
            <textarea
              class="vw-input"
              name="note"
              rows="2"
              [maxlength]="noteMaxLength"
              [(ngModel)]="note"
            ></textarea>
          </label>
          <button
            type="submit"
            class="vw-btn vw-btn--line start"
            [disabled]="saving() || note().trim() === event.internalNote"
          >
            Save note
          </button>
        </form>
      </section>
      @if (current.history; as history) {
        <app-event-history [entries]="history" />
      } @else {
        <p class="vw-card info">History could not be loaded. Reload the page to see it.</p>
      }
    }
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .half {
        flex: 1 1 380px;
      }

      .links {
        align-items: center;
        gap: 14px;
      }

      .note-form {
        display: flex;
        flex-direction: column;
        gap: 12px;
      }

      .reference {
        overflow-wrap: anywhere;
      }

      table {
        min-width: 640px;
      }

      dl,
      p {
        margin: 0;
      }

      dl div {
        border-bottom: 1px solid rgb(48 59 45 / 0.08);
        display: flex;
        font-size: 14px;
        gap: 12px;
        justify-content: space-between;
        padding: 9px 0;
      }

      dt {
        color: var(--v-text-muted);
        flex-shrink: 0;
      }

      dd {
        font-weight: 600;
        margin: 0;
        overflow-wrap: anywhere;
        text-align: right;
      }

      /* Here the name is long and the quantity short. */
      .deliver dt {
        flex-shrink: 1;
        overflow-wrap: anywhere;
      }

      .deliver dd {
        flex-shrink: 0;
      }
    `,
  ],
})
export class EventDetailComponent {
  private readonly events = inject(EventService);
  private readonly bookings = inject(BookingService);
  private eventId = '';
  private latestLoad = 0;

  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly task = signal<Task | null>(null);
  protected readonly correcting = signal<EventPurchase | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<EventErrorKind | null>(null);
  protected readonly notice = signal('');
  protected readonly note = signal('');
  protected readonly today = todayInMalaysia();
  protected readonly stages = EVENT_STAGE;
  protected readonly formatRm = formatRm;
  protected readonly formatPrintedInvitations = formatPrintedInvitations;
  protected readonly noteMaxLength = NOTE_MAX_LENGTH;

  constructor() {
    // The page links to other events, and the router then reuses this component.
    inject(ActivatedRoute)
      .paramMap.pipe(takeUntilDestroyed())
      .subscribe((parameters) => {
        this.eventId = parameters.get('eventId') ?? '';
        void this.load();
      });
  }

  protected async load(notice = ''): Promise<void> {
    const load = ++this.latestLoad;
    this.stop();
    this.notice.set('');
    this.state.set({ status: 'loading' });
    const [event, purchases, history] = await Promise.all([
      this.events.getEvent(this.eventId),
      this.events.listPurchases(this.eventId),
      this.events.listHistory(this.eventId),
    ]);
    if (load !== this.latestLoad) {
      return; // Another event was opened meanwhile.
    }
    if (!event.ok) {
      this.state.set({ status: 'error', error: event.error });
      return;
    }
    const { bookingRequestId } = event.value;
    const booking = bookingRequestId ? await this.bookings.getRequest(bookingRequestId) : null;
    if (load !== this.latestLoad) {
      return;
    }
    this.note.set(event.value.internalNote);
    this.notice.set(notice);
    this.state.set({
      status: 'ready',
      event: event.value,
      purchases: purchases.ok ? purchases.value : null,
      history: history.ok ? history.value : null,
      bookingReference: booking?.ok ? booking.value.reference : null,
      addons: booking ? (booking.ok ? booking.value.addons : null) : [],
    });
  }

  protected start(task: Task): void {
    this.stop();
    this.notice.set('');
    this.task.set(task);
  }

  protected correctPayment(purchase: EventPurchase): void {
    this.start('payment');
    this.correcting.set(purchase);
  }

  protected stop(): void {
    this.task.set(null);
    this.error.set(null);
  }

  protected async save(change: EventChange): Promise<void> {
    if (this.saving()) {
      return;
    }
    const { eventId } = this;
    this.error.set(null);
    this.saving.set(true);
    try {
      const result = await change.save();
      if (eventId !== this.eventId) {
        return; // Another event was opened meanwhile.
      }
      if (result.ok) {
        await this.load(change.notice);
      } else {
        this.error.set(result.error);
      }
    } finally {
      this.saving.set(false);
    }
  }

  protected async saveNote(submit: Event, event: AdminEvent): Promise<void> {
    submit.preventDefault();
    await this.save({
      notice: 'Note saved.',
      save: () => this.events.saveNote(event.id, this.note().trim()),
    });
  }

  protected coupleNames(event: AdminEvent): string {
    return [event.brideName, event.groomName].filter(Boolean).join(' & ');
  }

  protected featureNames(event: AdminEvent): string {
    return event.features.map((feature) => FEATURE_LABELS[feature]).join(', ');
  }

  protected total(purchases: EventPurchase[]): number {
    return purchases.reduce((sum, item) => sum + item.amountSen, 0);
  }
}
