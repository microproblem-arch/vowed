import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { todayInMalaysia } from '../../core/business-date';
import { type DetailsDraft, detailsProblems, toDetails } from '../bookings/booking-validation';
import { PackageChoiceComponent } from '../bookings/package-choice.component';
import { WeddingDetailsFieldsComponent } from '../bookings/wedding-details-fields.component';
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
  | { status: 'ready'; packages: PackageOption[] };

const NEXT_STEPS = [
  { title: 'You send your booking', detail: 'Event, date, venue, guests and package.' },
  {
    title: 'Dua Dara reviews it',
    detail: 'We check the details, and suggest a package if you did not choose one.',
  },
  { title: 'You pay', detail: 'You can pay once your booking is approved.' },
  { title: 'Your event is created', detail: 'With its own invitation and guest album.' },
];

/** Where a customer sends a booking. An Admin approves it before it can be paid. */
@Component({
  selector: 'app-request-booking',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [PackageChoiceComponent, RouterLink, WeddingDetailsFieldsComponent],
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
      <p class="muted" role="status">Loading packages…</p>
    } @else if (current.status === 'error') {
      <div class="vw-pane note" role="alert">
        <p>{{ messages[current.error] }}</p>
        <button type="button" class="vw-btn vw-btn--line" (click)="load()">Try again</button>
      </div>
    } @else {
      <div class="cols">
        <form class="wide" novalidate (submit)="send($event)">
          <section class="vw-pane card">
            <h2>1 · Your event</h2>
            <app-wedding-details-fields [(draft)]="draft" [problems]="shownProblems()" />
            <p class="vw-hint">
              Each event is booked on its own. Having a nikah and a sanding? Send a booking for
              each.
            </p>
          </section>
          <section class="vw-pane card">
            <h2>2 · Package</h2>
            <app-package-choice
              [packages]="current.packages"
              [(chosenId)]="packageId"
              noneLabel="Help me choose"
            />
            <p class="vw-hint">
              Your booking keeps the price and contents shown here, even if the package changes
              later.
            </p>
          </section>
          @if (error(); as failure) {
            <p class="vw-pane note failure" role="alert">{{ messages[failure] }}</p>
          }
          <button type="submit" class="vw-btn vw-btn--primary start" [disabled]="sending()">
            {{ sending() ? 'Sending…' : 'Send booking' }}
          </button>
        </form>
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

      .start {
        align-self: flex-start;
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
  private readonly submitted = signal(false);

  protected readonly state = signal<PageState>({ status: 'loading' });
  protected readonly draft = signal<DetailsDraft>({
    eventName: '',
    eventDate: '',
    venueName: '',
    expectedAttendance: null,
  });
  /** Null leaves the choice to Dua Dara. */
  protected readonly packageId = signal<string | null>(null);
  protected readonly sending = signal(false);
  protected readonly error = signal<OwnBookingErrorKind | null>(null);
  protected readonly shownProblems = computed(() =>
    this.submitted() ? detailsProblems(this.draft(), todayInMalaysia()) : {},
  );
  protected readonly nextSteps = NEXT_STEPS;
  protected readonly messages = OWN_BOOKING_ERROR_MESSAGES;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.bookings.listPackages();
    this.state.set(
      result.ok
        ? { status: 'ready', packages: result.value }
        : { status: 'error', error: result.error },
    );
  }

  protected async send(event: Event): Promise<void> {
    event.preventDefault();
    if (this.sending()) {
      return;
    }
    this.submitted.set(true);
    this.error.set(null);
    if (Object.keys(this.shownProblems()).length > 0) {
      return;
    }
    this.sending.set(true);
    const result = await this.bookings.send(toDetails(this.draft()), this.packageId());
    if (result.ok) {
      await this.router.navigateByUrl('/couple/bookings');
    } else {
      this.error.set(result.error);
    }
    this.sending.set(false);
  }
}
