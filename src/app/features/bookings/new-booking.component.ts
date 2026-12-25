import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { AddonService, type Addon } from '../addons/addon.service';
import { CustomerService, type Customer } from '../customers/customer.service';
import { PackageService, type Package } from '../packages/package.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingErrorComponent } from './booking-error.component';
import { loadError } from './booking-feedback';
import { BookingFormComponent } from './booking-form.component';
import { BookingService, type BookingErrorKind, type NewBooking } from './booking.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: BookingErrorKind }
  | { status: 'ready'; customer: Customer; packages: Package[]; addons: Addon[] };

/** Records a booking that a customer agreed with Dua Dara. The payment is confirmed on its own page. */
@Component({
  selector: 'app-new-booking',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingErrorComponent, BookingFormComponent, RouterLink],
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
      <p class="muted" role="status">Loading customer, packages and add-ons…</p>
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
      <app-booking-form
        [packages]="current.packages"
        [addons]="current.addons"
        [saving]="saving()"
        submitLabel="Save booking"
        savingLabel="Saving booking…"
        (completed)="save($event)"
      >
        @if (saveError(); as failure) {
          <app-booking-error title="Booking not saved" [error]="failure" (reload)="refresh()" />
        }
        <p class="vw-card info">
          The booking is approved when you save it. The event is created when you confirm the
          payment. Until then you can correct or cancel the booking.
        </p>
      </app-booking-form>
    }
  `,
  styles: [ADMIN_PAGE_STYLES, 'p { margin: 0; }'],
})
export class NewBookingComponent {
  private readonly bookings = inject(BookingService);
  private readonly customers = inject(CustomerService);
  private readonly packages = inject(PackageService);
  private readonly addons = inject(AddonService);
  private readonly router = inject(Router);
  private readonly customerId = inject(ActivatedRoute).snapshot.paramMap.get('customerId') ?? '';

  protected readonly bookingsLink = ['/admin/customers', this.customerId, 'bookings'];
  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly saving = signal(false);
  protected readonly saveError = signal<BookingErrorKind | null>(null);

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (this.state().status !== 'ready') {
      this.state.set({ status: 'loading' });
    }
    const [customer, packages, addons] = await Promise.all([
      this.customers.getCustomer(this.customerId),
      this.packages.listPackages(),
      this.addons.listAddons(),
    ]);
    if (!customer.ok) {
      this.fail(loadError(customer.error.kind));
    } else if (!packages.ok) {
      this.fail(loadError(packages.error));
    } else if (!addons.ok) {
      this.fail(loadError(addons.error));
    } else {
      this.state.set({
        status: 'ready',
        customer: customer.value,
        packages: packages.value.filter((item) => item.status !== 'inactive'),
        addons: addons.value.filter((item) => item.status === 'active'),
      });
    }
  }

  /** Shows today's prices, and keeps the form as it is. */
  protected async refresh(): Promise<void> {
    this.saveError.set(null);
    await this.load();
  }

  /** An open form stays, so nothing that was typed is lost. */
  private fail(error: BookingErrorKind): void {
    if (this.state().status === 'ready') {
      this.saveError.set(error);
    } else {
      this.state.set({ status: 'error', error });
    }
  }

  protected async save(booking: NewBooking): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.saveError.set(null);
    this.saving.set(true);
    try {
      const result = await this.bookings.createRequest(this.customerId, booking);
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
