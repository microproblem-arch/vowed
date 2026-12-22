import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { todayInMalaysia } from '../../core/business-date';
import { CustomerService, type Customer } from '../customers/customer.service';
import { PackageService, type Package } from '../packages/package.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import { loadError } from './booking-feedback';
import { type DetailsDraft, detailsProblems, toDetails } from './booking-validation';
import { BookingService, type BookingErrorKind } from './booking.service';
import { PackageChoiceComponent } from './package-choice.component';
import { WeddingDetailsFieldsComponent } from './wedding-details-fields.component';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: BookingErrorKind }
  | { status: 'ready'; customer: Customer; packages: Package[] };

/** Records a booking that a customer agreed with Dua Dara. The payment is confirmed on its own page. */
@Component({
  selector: 'app-new-booking',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    BookingErrorComponent,
    PackageChoiceComponent,
    RouterLink,
    WeddingDetailsFieldsComponent,
  ],
  template: `
    @let current = state();
    <div class="head">
      <div>
        <div class="crumbs">
          Admin / Customers /
          {{ current.status === 'ready' ? current.customer.fullName + ' /' : '' }} New booking
        </div>
        <h1>New event booking</h1>
      </div>
      <a [routerLink]="bookingsLink" class="vw-btn vw-btn--line">Back to bookings</a>
    </div>
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading customer and packages…</p>
    } @else if (current.status === 'error') {
      <app-booking-error
        title="Booking could not be started"
        [error]="current.error"
        (reload)="load()"
      />
    } @else if (!current.customer.isActive) {
      <app-booking-error title="Booking not possible" error="customer-deactivated" />
    } @else {
      <div class="vw-card box">
        <div>
          <b>{{ current.customer.fullName }}</b>
          <div class="vw-hint">{{ current.customer.email }}</div>
        </div>
      </div>
      <form class="form" novalidate (submit)="save($event)">
        <section class="vw-card box">
          <h2>1 · Wedding details</h2>
          <app-wedding-details-fields [(draft)]="draft" [problems]="shownProblems()" />
        </section>
        <section class="vw-card box">
          <h2>2 · Package</h2>
          <app-package-choice [packages]="current.packages" [(chosenId)]="packageId" />
          @if (submitted() && !packageId()) {
            <span class="problem">Choose a package.</span>
          }
          <span class="vw-hint">
            The price and contents are kept as they are now. Later package changes do not affect
            this booking.
          </span>
        </section>
        @if (saveError(); as failure) {
          <app-booking-error title="Booking not saved" [error]="failure" (reload)="load()" />
        }
        <div class="vw-card box">
          <span class="muted small">
            The booking is approved when you save it. The event is created when the payment is
            confirmed. Until then you can correct or cancel the booking.
          </span>
          <button type="submit" class="vw-btn vw-btn--primary start" [disabled]="saving()">
            {{ saving() ? 'Saving booking…' : 'Save booking' }}
          </button>
        </div>
      </form>
    }
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .form {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }

      p {
        margin: 0;
      }
    `,
  ],
})
export class NewBookingComponent {
  private readonly bookings = inject(BookingService);
  private readonly customers = inject(CustomerService);
  private readonly packages = inject(PackageService);
  private readonly router = inject(Router);
  private readonly customerId = inject(ActivatedRoute).snapshot.paramMap.get('customerId') ?? '';

  protected readonly bookingsLink = ['/admin/customers', this.customerId, 'bookings'];
  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly draft = signal<DetailsDraft>({
    eventName: '',
    eventDate: '',
    venueName: '',
    expectedAttendance: null,
  });
  protected readonly packageId = signal<string | null>(null);
  protected readonly submitted = signal(false);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<BookingErrorKind | null>(null);
  protected readonly shownProblems = computed(() =>
    this.submitted() ? detailsProblems(this.draft(), todayInMalaysia()) : {},
  );

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    this.saveError.set(null);
    const [customer, packages] = await Promise.all([
      this.customers.getCustomer(this.customerId),
      this.packages.listPackages(),
    ]);
    if (!customer.ok) {
      this.state.set({ status: 'error', error: loadError(customer.error.kind) });
    } else if (!packages.ok) {
      this.state.set({ status: 'error', error: loadError(packages.error) });
    } else {
      this.state.set({
        status: 'ready',
        customer: customer.value,
        packages: packages.value.filter((item) => item.status !== 'inactive'),
      });
    }
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    this.submitted.set(true);
    this.saveError.set(null);
    const packageId = this.packageId();
    if (!packageId || Object.keys(this.shownProblems()).length > 0) {
      return;
    }

    this.saving.set(true);
    try {
      const result = await this.bookings.createRequest(
        this.customerId,
        packageId,
        toDetails(this.draft()),
      );
      if (result.ok) {
        await this.router.navigate(['/admin/bookings', result.value]);
      } else {
        this.saveError.set(result.error);
      }
    } finally {
      this.saving.set(false);
    }
  }
}
