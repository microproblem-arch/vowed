import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { todayInMalaysia } from '../../core/business-date';
import { formatRm } from '../../core/models/booking.model';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { PackageService, type Package } from '../packages/package.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import { REQUEST_STATUS, loadError } from './booking-feedback';
import { BookingPaymentComponent } from './booking-payment.component';
import { type DetailsDraft, detailsProblems, toDetails } from './booking-validation';
import {
  BookingService,
  type AgreedPackage,
  type BookingErrorKind,
  type BookingRequest,
  type BookingResult,
  type Payment,
} from './booking.service';
import { PackageChoiceComponent } from './package-choice.component';
import { WeddingDetailsFieldsComponent } from './wedding-details-fields.component';

type PageState =
  | { status: 'loading' }
  | { status: 'ready'; request: BookingRequest }
  | { status: 'error'; error: BookingErrorKind };

type Task = 'details' | 'package' | 'decline' | 'cancel';

const EMPTY_DETAILS: DetailsDraft = {
  eventName: '',
  eventDate: '',
  venueName: '',
  expectedAttendance: null,
};
const REASON_MAX_LENGTH = 300;

/** One booking: correct it, decline or cancel it, or confirm its payment. */
@Component({
  selector: 'app-booking-request',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BookingErrorComponent,
    BookingPaymentComponent,
    DatePipe,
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
      @let isOpen = request.status === 'submitted';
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
                <dt>Agreed price</dt>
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
                <dt>Internal allocation <span class="admin-only">Admin only</span></dt>
                <dd>{{ agreed.contents.storageGb }} GB</dd>
              </div>
            </dl>
            <span class="vw-hint">
              Kept as it was when this package was chosen. Later package changes do not affect it.
            </span>
          } @else {
            <p class="muted">
              The customer did not choose a package. Choose one before confirming a payment.
            </p>
          }
        </section>
      </div>
      @if (isOpen && !task()) {
        @if (request.agreedPackage && request.customerIsActive) {
          <app-booking-payment
            [request]="request"
            [agreed]="request.agreedPackage"
            [saving]="saving()"
            [error]="error()"
            (confirmed)="confirmPayment(request, request.agreedPackage, $event)"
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
          <h2>{{ action === 'decline' ? 'Decline' : 'Cancel' }} this booking?</h2>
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
              {{
                saving() ? 'Saving…' : action === 'decline' ? 'Decline booking' : 'Cancel booking'
              }}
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
  private readonly requestId = inject(ActivatedRoute).snapshot.paramMap.get('requestId') ?? '';
  private readonly submitted = signal(false);

  protected readonly state = signal<PageState>({ status: 'loading' });
  /** The form that is open. The payment form is hidden meanwhile, so it never uses unsaved values. */
  protected readonly task = signal<Task | null>(null);
  protected readonly saving = signal(false);
  protected readonly error = signal<BookingErrorKind | null>(null);
  protected readonly notice = signal('');

  protected readonly details = signal<DetailsDraft>(EMPTY_DETAILS);
  private readonly savedDate = signal('');
  protected readonly detailsIssues = computed(() =>
    this.submitted() ? detailsProblems(this.details(), todayInMalaysia(), this.savedDate()) : {},
  );
  /** Null until they are loaded. */
  protected readonly packages = signal<Package[] | null>(null);
  protected readonly packageId = signal<string | null>(null);
  protected readonly reason = signal('');
  protected readonly reasonMissing = computed(() => this.submitted() && !this.reason().trim());

  protected readonly chips = REQUEST_STATUS;
  protected readonly formatRm = formatRm;
  protected readonly reasonMaxLength = REASON_MAX_LENGTH;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.stop();
    this.notice.set('');
    this.state.set({ status: 'loading' });
    const result = await this.bookings.getRequest(this.requestId);
    this.state.set(
      result.ok
        ? { status: 'ready', request: result.value }
        : { status: 'error', error: result.error },
    );
  }

  protected async reloadWith(notice: string): Promise<void> {
    await this.load();
    this.notice.set(notice);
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

  protected async saveDetails(event: Event, request: BookingRequest): Promise<void> {
    event.preventDefault();
    this.submitted.set(true);
    if (Object.keys(this.detailsIssues()).length === 0) {
      await this.save('Wedding details corrected.', () =>
        this.bookings.correctDetails(request.id, toDetails(this.details())),
      );
    }
  }

  protected async savePackage(request: BookingRequest): Promise<void> {
    await this.save('Package changed. The agreed price was updated.', () =>
      this.bookings.changePackage(request.id, this.packageId()!),
    );
  }

  protected async confirmPayment(
    request: BookingRequest,
    agreed: AgreedPackage,
    payment: Payment,
  ): Promise<void> {
    await this.save('Payment confirmed. The event was created.', () =>
      this.bookings.confirmPayment(request, agreed.contents.id, payment),
    );
  }

  protected async close(request: BookingRequest, action: 'decline' | 'cancel'): Promise<void> {
    this.submitted.set(true);
    if (!this.reasonMissing()) {
      await this.save(action === 'decline' ? 'Booking declined.' : 'Booking cancelled.', () =>
        this.bookings.closeRequest(request.id, action, this.reason().trim()),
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
  };
}
