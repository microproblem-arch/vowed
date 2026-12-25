import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import type { AddonOption } from '../addons/addon.service';
import { BookingFormComponent } from '../bookings/booking-form.component';
import type { NewBooking } from '../bookings/booking.service';
import { COUPLE_PAGE_STYLES } from '../couple/couple-page.styles';
import type { PackageOption } from '../packages/package.service';
import {
  OWN_BOOKING_ERROR_MESSAGES,
  OwnBookingService,
  type OwnBookingErrorKind,
} from './own-booking.service';

type PageState =
  | { status: 'loading' }
  | { status: 'error'; error: OwnBookingErrorKind }
  | { status: 'ready'; packages: PackageOption[]; addons: AddonOption[] };

const NEXT_STEPS = [
  { title: 'You send your booking', detail: 'Wedding details, package and add-ons.' },
  {
    title: 'Dua Dara reviews it',
    detail: 'We check the date and the add-ons, and contact you if something is not available.',
  },
  { title: 'You pay', detail: 'We send the payment instructions on WhatsApp after approval.' },
  { title: 'Your event is created', detail: 'With its own invitation and guest album.' },
];

/** Where a customer sends a booking. An Admin approves it before it can be paid. */
@Component({
  selector: 'app-request-booking',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [BookingFormComponent, RouterLink],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">New booking</div>
        <h1>Tell us about your event</h1>
      </div>
      <a routerLink="/couple/bookings" class="vw-btn vw-btn--line">Back to your bookings</a>
    </div>
    @let current = state();
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading packages and add-ons…</p>
    } @else if (current.status === 'error') {
      <div class="vw-pane note" role="alert">
        <p>{{ messages[current.error] }}</p>
        <button type="button" class="vw-btn vw-btn--line" (click)="load()">Try again</button>
      </div>
    } @else {
      <div class="cols">
        <app-booking-form
          class="wide"
          [packages]="current.packages"
          [addons]="current.addons"
          [saving]="sending()"
          submitLabel="Send booking"
          savingLabel="Sending…"
          (completed)="send($event)"
        >
          @if (error(); as failure) {
            <p class="vw-pane note failure" role="alert">{{ messages[failure] }}</p>
          }
        </app-booking-form>
        <aside class="narrow">
          <div class="vw-pane card">
            <div class="vw-eyebrow">What happens next</div>
            @for (step of nextSteps; track step.title) {
              <div class="step">
                <span class="number">{{ $index + 1 }}</span>
                <div>
                  <b>{{ step.title }}</b>
                  <div class="vw-hint">{{ step.detail }}</div>
                </div>
              </div>
            }
          </div>
          <div class="vw-pane note">Nothing is charged when you send a booking.</div>
        </aside>
      </div>
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .card {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 22px;
      }

      .step {
        display: flex;
        font-size: 14px;
        gap: 12px;
      }

      p {
        margin: 0;
      }

      .failure {
        color: var(--v-danger);
      }
    `,
  ],
})
export class RequestBookingComponent {
  private readonly bookings = inject(OwnBookingService);
  private readonly router = inject(Router);

  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly sending = signal(false);
  protected readonly error = signal<OwnBookingErrorKind | null>(null);
  protected readonly nextSteps = NEXT_STEPS;
  protected readonly messages = OWN_BOOKING_ERROR_MESSAGES;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    if (this.state().status !== 'ready') {
      this.state.set({ status: 'loading' });
    }
    const [packages, addons] = await Promise.all([
      this.bookings.listPackages(),
      this.bookings.listAddons(),
    ]);
    if (!packages.ok) {
      this.fail(packages.error);
    } else if (!addons.ok) {
      this.fail(addons.error);
    } else {
      this.state.set({ status: 'ready', packages: packages.value, addons: addons.value });
    }
  }

  /** An open form stays, so nothing that was typed is lost. */
  private fail(error: OwnBookingErrorKind): void {
    if (this.state().status === 'ready') {
      this.error.set(error);
    } else {
      this.state.set({ status: 'error', error });
    }
  }

  protected async send(booking: NewBooking): Promise<void> {
    if (this.sending()) {
      return;
    }
    this.error.set(null);
    this.sending.set(true);
    const result = await this.bookings.send(booking);
    if (result.ok) {
      // That page reads the saved booking back before it offers WhatsApp.
      await this.router.navigateByUrl('/couple/bookings', { info: result.value });
    } else {
      this.error.set(result.error);
      if (result.error === 'offer-changed') {
        // The form keeps what was typed, and shows the new prices.
        await this.load();
      }
    }
    this.sending.set(false);
  }
}
