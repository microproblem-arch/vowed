import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { todayInMalaysia } from '../../core/business-date';
import { formatRm } from '../../core/models/booking.model';
import { formatPhone } from '../../core/phone';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { AddonChoiceComponent } from '../addons/addon-choice.component';
import { AddonService, type Addon, type AddonOption } from '../addons/addon.service';
import { type AddonQuantities, quantityProblem, toAddonLines } from '../addons/addon-validation';
import { EventHistoryComponent } from '../events/event-history.component';
import type { HistoryEntry } from '../events/event.service';
import { formatPrintedInvitations } from '../packages/package-feedback';
import { PackageService, type Package } from '../packages/package.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import { REQUEST_STATUS, loadError } from './booking-feedback';
import { BookingPaymentComponent } from './booking-payment.component';
import { BookingTotalComponent } from './booking-total.component';
import { bookingChangeLines, bookingWhatsappUrl } from './booking-whatsapp';
import {
  type DetailsDraft,
  EMPTY_DETAILS,
  bookingDetailsProblems,
  toBookingDetails,
} from './booking-validation';
import {
  BookingService,
  type BookingErrorKind,
  type BookingRequest,
  type BookingResult,
  type Payment,
} from './booking.service';
import { PackageChoiceComponent } from './package-choice.component';
import { WeddingDetailsFieldsComponent } from './wedding-details-fields.component';

type PageState =
  | { status: 'loading' }
  /** The history is null when it could not be loaded. */
  | { status: 'ready'; request: BookingRequest; history: HistoryEntry[] | null }
  | { status: 'error'; error: BookingErrorKind };

type ClosingTask = 'decline' | 'cancel';

type Task = 'details' | 'package' | 'addons' | ClosingTask;

/** The tasks that need a reason and cannot be undone. */
const CLOSING: Record<ClosingTask, { title: string; button: string; notice: string }> = {
  decline: {
    title: 'Decline this booking?',
    button: 'Decline booking',
    notice: 'Booking declined.',
  },
  cancel: {
    title: 'Cancel this booking?',
    button: 'Cancel booking',
    notice: 'Booking cancelled.',
  },
};

const REASON_MAX_LENGTH = 300;
const WHATSAPP_GREETING = 'Hello, this is Dua Dara about your Vowed booking.';

/** One booking: approve it, correct it, decline or cancel it, or confirm its payment. */
@Component({
  selector: 'app-booking-request',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AddonChoiceComponent,
    BookingErrorComponent,
    BookingPaymentComponent,
    BookingTotalComponent,
    DatePipe,
    EventHistoryComponent,
    FormsModule,
    PackageChoiceComponent,
    RouterLink,
    StatusChipComponent,
    WeddingDetailsFieldsComponent,
  ],
  template: `
    @let current = state();
    <div class="head">
      <div>
        <div class="crumbs">Admin / Bookings</div>
        <h1>{{ current.status === 'ready' ? current.request.eventName : 'Booking' }}</h1>
        @if (current.status === 'ready') {
          <div class="muted">
            Booking reference <b class="vw-reference">{{ current.request.reference }}</b>
          </div>
        }
      </div>
      <a routerLink="/admin/bookings" class="vw-btn vw-btn--line">All bookings</a>
    </div>
    @if (notice()) {
      <p class="vw-card info" role="status">{{ notice() }}</p>
    }
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading booking…</p>
    } @else if (current.status === 'error') {
      <app-booking-error
        title="Booking could not be loaded"
        [error]="current.error"
        (reload)="load()"
      />
    } @else {
      @let request = current.request;
      @let isOpen = request.status === 'submitted' || request.status === 'approved';
      <section class="vw-card box">
        <div class="row">
          <div>
            <b>{{ request.customerName }}</b>
            <div class="vw-hint">{{ request.customerEmail }}</div>
          </div>
          <div class="actions">
            <app-status-chip
              [kind]="chips[request.status].kind"
              [label]="chips[request.status].label"
            />
            <a [routerLink]="['/admin/customers', request.customerId, 'bookings']"
              >All bookings of this customer</a
            >
          </div>
        </div>
        @if (request.eventId) {
          <a [routerLink]="['/admin/events', request.eventId]" class="vw-btn vw-btn--line start">
            Open event
          </a>
        }
        @if (request.closingReason) {
          <p><b>Reason:</b> {{ request.closingReason }}</p>
        }
        @if (isOpen && !request.customerIsActive) {
          <p class="problem">
            This customer is deactivated. Reactivate the account before confirming a payment.
          </p>
        }
      </section>
      @if (task() && error(); as failure) {
        <app-booking-error title="Change not saved" [error]="failure" (reload)="load()" />
      }
      <div class="cols">
        <section class="vw-card box half">
          <div class="row">
            <h2>Wedding details</h2>
            @if (isOpen && !task()) {
              <button
                type="button"
                class="vw-btn vw-btn--line"
                [disabled]="saving()"
                (click)="editDetails(request)"
              >
                Correct details
              </button>
            }
          </div>
          @if (task() === 'details') {
            <form class="form" novalidate (submit)="saveDetails($event, request)">
              <app-wedding-details-fields [(draft)]="details" [problems]="detailsIssues()" />
              <div class="actions">
                <button type="submit" class="vw-btn vw-btn--primary" [disabled]="saving()">
                  {{ saving() ? 'Saving…' : 'Save details' }}
                </button>
                <button
                  type="button"
                  class="vw-btn vw-btn--line"
                  [disabled]="saving()"
                  (click)="stop()"
                >
                  Back
                </button>
              </div>
            </form>
          } @else {
            <dl>
              <div>
                <dt>Wedding date</dt>
                <dd>{{ request.eventDate | date: 'EEEE, d MMMM y' }}</dd>
              </div>
              <div>
                <dt>Venue</dt>
                <dd>{{ request.venueName }}</dd>
              </div>
              <div>
                <dt>Expected attendance</dt>
                <dd>{{ request.expectedAttendance.toLocaleString() }} guests</dd>
              </div>
              <div>
                <dt>WhatsApp number</dt>
                <dd>
                  @if (request.contactPhone; as phone) {
                    <a target="_blank" rel="noopener" [href]="whatsappUrl(phone, request)">{{
                      formatPhone(phone)
                    }}</a>
                  } @else {
                    Not given
                  }
                </dd>
              </div>
              <div>
                <dt>Received</dt>
                <dd>{{ request.createdAt | date: 'd MMM y, h:mm a' }}</dd>
              </div>
            </dl>
          }
        </section>
        <section class="vw-card box half">
          <div class="row">
            <h2>Agreed package</h2>
            @if (isOpen && !task()) {
              <button
                type="button"
                class="vw-btn vw-btn--line"
                [disabled]="saving()"
                (click)="choosePackage()"
              >
                {{ request.agreedPackage ? 'Change package' : 'Choose package' }}
              </button>
            }
          </div>
          @if (task() === 'package') {
            @if (packages(); as choices) {
              <app-package-choice [packages]="choices" [(chosenId)]="packageId" />
            } @else if (!error()) {
              <p class="muted" role="status">Loading packages…</p>
            }
            <span class="vw-hint">The new package’s current price replaces the agreed one.</span>
            <div class="actions">
              <button
                type="button"
                class="vw-btn vw-btn--primary"
                [disabled]="saving() || !packageId()"
                (click)="savePackage(request)"
              >
                {{ saving() ? 'Saving…' : 'Save package' }}
              </button>
              <button
                type="button"
                class="vw-btn vw-btn--line"
                [disabled]="saving()"
                (click)="stop()"
              >
                Back
              </button>
            </div>
          } @else if (request.agreedPackage; as agreed) {
            <dl>
              <div>
                <dt>Package</dt>
                <dd>{{ agreed.contents.name }}</dd>
              </div>
              <div>
                <dt>Package price</dt>
                <dd>{{ formatRm(agreed.priceSen) }}</dd>
              </div>
              <div>
                <dt>Guest uploads</dt>
                <dd>{{ agreed.contents.uploadDays }} days after the event</dd>
              </div>
              <div>
                <dt>Album kept</dt>
                <dd>{{ agreed.contents.retentionDays }} days after the event</dd>
              </div>
              <div>
                <dt>Photo storage</dt>
                <dd>{{ agreed.contents.storageGb }} GB</dd>
              </div>
              <div>
                <dt>Printed invitations</dt>
                <dd>{{ formatPrintedInvitations(agreed.contents.printedInvitations) }}</dd>
              </div>
            </dl>
            <span class="vw-hint">
              Kept as it was when this package was chosen. Later package changes do not affect it.
            </span>
          } @else {
            <p class="muted">The customer did not choose a package. Choose one before approving.</p>
          }
        </section>
      </div>
      <section class="vw-card box">
        <div class="row">
          <h2>Add-ons and total</h2>
          @if (isOpen && !task()) {
            <button
              type="button"
              class="vw-btn vw-btn--line"
              [disabled]="saving()"
              (click)="chooseAddons(request)"
            >
              Correct add-ons
            </button>
          }
        </div>
        @if (task() === 'addons') {
          @if (addonOptions(); as options) {
            <app-addon-choice [addons]="options" [(quantities)]="quantities" />
          } @else if (!error()) {
            <p class="muted" role="status">Loading add-ons…</p>
          }
          <span class="vw-hint">
            Add-ons that were already agreed keep their price. New ones get today’s price.
          </span>
          <div class="actions">
            <button
              type="button"
              class="vw-btn vw-btn--primary"
              [disabled]="saving() || !addonOptions() || hasQuantityProblem()"
              (click)="saveAddons(request)"
            >
              {{ saving() ? 'Saving…' : 'Save add-ons' }}
            </button>
            <button
              type="button"
              class="vw-btn vw-btn--line"
              [disabled]="saving()"
              (click)="stop()"
            >
              Back
            </button>
          </div>
        } @else if (request.agreedPackage && request.totalSen !== null) {
          <app-booking-total
            [packageName]="request.agreedPackage.contents.name + ' package'"
            [priceSen]="request.agreedPackage.priceSen"
            [addons]="request.addons"
            [totalSen]="request.totalSen"
          />
        } @else {
          <p class="muted">The total appears when a package is chosen.</p>
        }
      </section>
      @if (isOpen && !task()) {
        @if (request.customerUpdateNeeded && request.totalSen !== null) {
          <section class="vw-card box">
            <h2>Tell the customer about the changes</h2>
            <p>
              The package or add-ons changed.
              @if (request.approvedTotalSen === null) {
                The total is now {{ formatRm(request.totalSen) }}.
              } @else if (request.approvedTotalSen === request.totalSen) {
                The total is still {{ formatRm(request.totalSen) }}.
              } @else {
                Approved: {{ formatRm(request.approvedTotalSen) }}. New total:
                {{ formatRm(request.totalSen) }}.
              }
            </p>
            @if (request.contactPhone; as phone) {
              <a
                class="vw-btn vw-btn--line start"
                target="_blank"
                rel="noopener"
                [href]="whatsappUrl(phone, request)"
              >
                Send the changes on WhatsApp
              </a>
            }
            <label class="informed">
              <input
                type="checkbox"
                name="informed"
                [checked]="customerInformed()"
                (change)="confirmInformed($event)"
              />
              I told the customer about these changes and the total of
              {{ formatRm(request.totalSen) }}
            </label>
          </section>
        }
        @if (request.status === 'submitted') {
          <section class="vw-card box">
            <h2>Approve this booking</h2>
            <span class="muted small">
              Check that the date and add-ons are available, and that the details and total are
              right. After approval, select the customer’s WhatsApp number above to send the payment
              instructions.
            </span>
            @if (error(); as failure) {
              <app-booking-error title="Not approved" [error]="failure" (reload)="load()" />
            }
            <button
              type="button"
              class="vw-btn vw-btn--primary start"
              [disabled]="saving() || !request.agreedPackage"
              (click)="approve(request)"
            >
              {{ saving() ? 'Approving…' : 'Approve booking' }}
            </button>
          </section>
        } @else if (
          request.agreedPackage && request.totalSen !== null && request.customerIsActive
        ) {
          <app-booking-payment
            [request]="request"
            [agreed]="request.agreedPackage"
            [totalSen]="request.totalSen"
            [saving]="saving()"
            [error]="error()"
            (confirmed)="confirmPayment(request, $event)"
            (reload)="load()"
          />
        }
        <section class="vw-card box">
          <h2>Stop this booking</h2>
          <span class="muted small">
            Decline it when Dua Dara cannot take the booking. Cancel it when the customer no longer
            wants it.
          </span>
          <div class="actions">
            <button
              type="button"
              class="vw-btn vw-btn--line"
              [disabled]="saving()"
              (click)="start('decline')"
            >
              Decline booking
            </button>
            <button
              type="button"
              class="vw-btn vw-btn--line"
              [disabled]="saving()"
              (click)="start('cancel')"
            >
              Cancel booking
            </button>
          </div>
        </section>
      }
      @let action = task();
      @if (action === 'decline' || action === 'cancel') {
        <form class="vw-card box" novalidate (ngSubmit)="close(request, action)">
          <h2>{{ closing[action].title }}</h2>
          <label class="vw-field">
            Reason
            <textarea
              class="vw-input"
              name="reason"
              rows="2"
              [maxlength]="reasonMaxLength"
              [attr.aria-invalid]="reasonMissing() ? true : null"
              [ngModel]="reason()"
              (ngModelChange)="reason.set($event)"
            ></textarea>
            @if (reasonMissing()) {
              <span class="problem">Enter a reason.</span>
            }
            <span class="vw-hint">Kept in the history. This cannot be undone.</span>
          </label>
          <div class="actions">
            <button type="submit" class="vw-btn vw-btn--primary" [disabled]="saving()">
              {{ saving() ? 'Saving…' : closing[action].button }}
            </button>
            <button
              type="button"
              class="vw-btn vw-btn--line"
              [disabled]="saving()"
              (click)="stop()"
            >
              Back
            </button>
          </div>
        </form>
      }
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

      .form {
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      dl,
      p {
        margin: 0;
      }

      .informed {
        align-items: center;
        display: flex;
        font-size: 14px;
        gap: 10px;
        min-height: 44px;
      }

      .informed input {
        accent-color: var(--v-primary);
        flex: none;
        height: 18px;
        width: 18px;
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
      }

      dd {
        font-weight: 600;
        margin: 0;
        overflow-wrap: anywhere;
        text-align: right;
      }
    `,
  ],
})
export class BookingRequestComponent {
  private readonly bookings = inject(BookingService);
  private readonly packageService = inject(PackageService);
  private readonly addonService = inject(AddonService);
  private readonly requestId = inject(ActivatedRoute).snapshot.paramMap.get('requestId') ?? '';
  private readonly submitted = signal(false);

  protected readonly state = signal<PageState>({ status: 'loading' });
  /** The form that is open. The payment form is hidden meanwhile, so it never uses unsaved values. */
  protected readonly task = signal<Task | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<BookingErrorKind | null>(null);
  protected readonly notice = signal('');
  /** Whether the Admin told the customer about the booking as it is shown. Every reload asks again. */
  protected readonly customerInformed = signal(false);

  protected readonly details = signal<DetailsDraft>(EMPTY_DETAILS);
  private readonly savedDate = signal('');
  protected readonly detailsIssues = computed(() =>
    this.submitted()
      ? bookingDetailsProblems(this.details(), todayInMalaysia(), this.savedDate())
      : {},
  );
  /** Null until they are loaded. */
  protected readonly packages = signal<Package[] | null>(null);
  protected readonly packageId = signal<string | null>(null);
  /** Null until they are loaded. */
  protected readonly addonOptions = signal<AddonOption[] | null>(null);
  protected readonly quantities = signal<AddonQuantities>({});
  protected readonly hasQuantityProblem = computed(() =>
    this.addonOptions()?.some((item) => quantityProblem(item, this.quantities()[item.id])),
  );
  protected readonly reason = signal('');
  protected readonly reasonMissing = computed(() => this.submitted() && !this.reason().trim());

  protected readonly chips = REQUEST_STATUS;
  protected readonly closing = CLOSING;
  protected readonly formatRm = formatRm;
  protected readonly formatPrintedInvitations = formatPrintedInvitations;
  protected readonly formatPhone = formatPhone;
  protected readonly reasonMaxLength = REASON_MAX_LENGTH;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.stop();
    this.notice.set('');
    this.customerInformed.set(false);
    this.state.set({ status: 'loading' });
    const [result, history] = await Promise.all([
      this.bookings.getRequest(this.requestId),
      this.bookings.listHistory(this.requestId),
    ]);
    this.state.set(
      result.ok
        ? {
            status: 'ready',
            request: result.value,
            history: history.ok ? history.value : null,
          }
        : { status: 'error', error: result.error },
    );
  }

  protected async reloadWith(notice: string): Promise<void> {
    await this.load();
    this.notice.set(notice);
  }

  protected whatsappUrl(phone: string, request: BookingRequest): string {
    return bookingWhatsappUrl(phone, WHATSAPP_GREETING, request, bookingChangeLines(request));
  }

  protected confirmInformed(event: Event): void {
    this.customerInformed.set((event.target as HTMLInputElement).checked);
    this.error.set(null);
  }

  protected start(task: Task): void {
    this.stop();
    this.notice.set('');
    this.reason.set('');
    this.task.set(task);
  }

  protected stop(): void {
    this.task.set(null);
    this.submitted.set(false);
    this.error.set(null);
  }

  protected editDetails(request: BookingRequest): void {
    this.start('details');
    this.savedDate.set(request.eventDate);
    this.details.set(toDetailsDraft(request));
  }

  protected async choosePackage(): Promise<void> {
    this.start('package');
    this.packageId.set(null);
    this.packages.set(null);
    const result = await this.packageService.listPackages();
    // The Admin may have gone back and opened another form meanwhile.
    if (this.task() !== 'package') {
      return;
    }
    if (result.ok) {
      this.packages.set(result.value.filter((item) => item.status !== 'inactive'));
    } else {
      this.error.set(loadError(result.error));
    }
  }

  protected async chooseAddons(request: BookingRequest): Promise<void> {
    this.start('addons');
    this.addonOptions.set(null);
    this.quantities.set(
      Object.fromEntries(request.addons.map((line) => [line.addonId, line.quantity])),
    );
    const result = await this.addonService.listAddons();
    // The Admin may have gone back and opened another form meanwhile.
    if (this.task() !== 'addons') {
      return;
    }
    if (result.ok) {
      this.addonOptions.set(addonOptionsFor(request, result.value));
    } else {
      this.error.set(loadError(result.error));
    }
  }

  protected async saveDetails(event: Event, request: BookingRequest): Promise<void> {
    event.preventDefault();
    this.submitted.set(true);
    if (Object.keys(this.detailsIssues()).length === 0) {
      await this.save('Wedding details corrected.', () =>
        this.bookings.correctDetails(request.id, toBookingDetails(this.details())),
      );
    }
  }

  protected async savePackage(request: BookingRequest): Promise<void> {
    await this.save('Package changed.', () =>
      this.bookings.changePackage(request.id, this.packageId()!),
    );
    this.explainEndedApproval(request);
  }

  protected async saveAddons(request: BookingRequest): Promise<void> {
    const lines = toAddonLines(this.addonOptions() ?? [], this.quantities());
    await this.save('Add-ons corrected.', () => this.bookings.correctAddons(request.id, lines));
    this.explainEndedApproval(request);
  }

  /** Compares with the booking that was read again, because the database decides this. */
  private explainEndedApproval(before: BookingRequest): void {
    const current = this.state();
    if (
      before.status === 'approved' &&
      current.status === 'ready' &&
      current.request.status === 'submitted'
    ) {
      this.notice.update(
        (notice) => `${notice} The total changed, so this booking needs approval again.`,
      );
    }
  }

  protected async approve(request: BookingRequest): Promise<void> {
    if (this.mustInformFirst(request)) {
      return;
    }
    await this.save('Booking approved. Send the customer the payment instructions.', () =>
      this.bookings.approveRequest(request, this.customerInformed()),
    );
  }

  /** The database refuses this too. */
  private mustInformFirst(request: BookingRequest): boolean {
    const isMissing = request.customerUpdateNeeded && !this.customerInformed();
    this.error.set(isMissing ? 'customer-not-informed' : null);
    return isMissing;
  }

  protected async confirmPayment(request: BookingRequest, payment: Payment): Promise<void> {
    if (this.mustInformFirst(request)) {
      return;
    }
    await this.save('Payment confirmed. The event was created.', () =>
      this.bookings.confirmPayment(request, payment, this.customerInformed()),
    );
  }

  protected async close(request: BookingRequest, action: ClosingTask): Promise<void> {
    this.submitted.set(true);
    if (!this.reasonMissing()) {
      const reason = this.reason().trim();
      await this.save(CLOSING[action].notice, () =>
        this.bookings.closeRequest(request.id, action, reason),
      );
    }
  }

  private async save(notice: string, change: () => Promise<BookingResult<unknown>>): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.error.set(null);
    this.saving.set(true);
    try {
      const result = await change();
      if (result.ok) {
        await this.reloadWith(notice);
      } else {
        this.error.set(result.error);
      }
    } finally {
      this.saving.set(false);
    }
  }
}

function toDetailsDraft(request: BookingRequest): DetailsDraft {
  return {
    eventName: request.eventName,
    eventDate: request.eventDate,
    venueName: request.venueName,
    expectedAttendance: request.expectedAttendance,
    contactPhone: request.contactPhone ? formatPhone(request.contactPhone) : '',
  };
}

/** The add-ons on sale, and those already in the booking with what was agreed, also when no longer sold. */
function addonOptionsFor(request: BookingRequest, addons: Addon[]): AddonOption[] {
  return addons.flatMap((addon) => {
    const agreed = request.addons.find((line) => line.addonId === addon.id);
    if (!agreed) {
      return addon.status === 'active' ? [addon] : [];
    }
    const { name, unitPriceSen, quantity } = agreed;
    return [
      {
        ...addon,
        name,
        lineName: name,
        unitPriceSen,
        // The booking has it as an option, so the database allows one, also after it left the service.
        maxQuantity: agreed.groupId ? 1 : Math.max(addon.maxQuantity, quantity),
        // It may have joined or left a service since. The booking keeps what it was.
        group: agreed.groupId === addon.group?.id ? addon.group : null,
      },
    ];
  });
}
