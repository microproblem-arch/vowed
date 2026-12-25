import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject, resource } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { daysUntil } from '../../core/business-date';
import { MeterComponent } from '../../shared/ui/meter.component';
import { StatCardComponent } from '../../shared/ui/stat-card.component';
import { OwnBookingService } from '../payments/own-booking.service';
import { CoupleEventService, type CoupleEvent } from './couple-event.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { eventTitle, setupSteps } from './event-setup';

/** The selected event at a glance, and what the couple should do next. */
@Component({
  selector: 'app-couple-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, DatePipe, MeterComponent, RouterLink, StatCardComponent],
  templateUrl: './couple-dashboard.component.html',
  styleUrl: './couple-dashboard.component.scss',
  styles: [COUPLE_PAGE_STYLES],
})
export class CoupleDashboardComponent {
  private readonly auth = inject(AuthService);
  private readonly service = inject(CoupleEventService);
  private readonly ownBookings = inject(OwnBookingService);
  protected readonly store = inject(CoupleEventStore);

  protected readonly accountName = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized' ? state.profile.fullName : '';
  });
  protected readonly daysLeft = computed(() => {
    const event = this.store.selected();
    return event ? daysUntil(event.eventDate) : 0;
  });
  protected readonly steps = computed(() => {
    const event = this.store.selected();
    return event ? setupSteps(event) : [];
  });
  protected readonly stepsDone = computed(() => this.steps().filter((step) => step.done).length);

  /** Where the first unfinished setup step is done. */
  protected readonly nextPage = computed(
    () => this.steps().find((step) => !step.done)?.page ?? 'invitation',
  );

  /** Undefined until it is loaded, or when loading failed. */
  protected readonly activity = resource({
    // Guests can only join a published event.
    params: () => {
      const event = this.store.selected();
      return event?.stage === 'published' ? event.id : undefined;
    },
    loader: async ({ params }) => {
      const result = await this.service.countActivity(params);
      return result.ok ? result.value : undefined;
    },
  });
  /** Bookings that wait for the customer's payment. */
  protected readonly toPay = resource({
    loader: async () => {
      const result = await this.ownBookings.listBookings();
      return result.ok ? result.value.filter(({ status }) => status === 'approved') : [];
    },
  });

  protected readonly title = eventTitle;

  constructor() {
    // Dua Dara may have changed an event since the portal was opened.
    void this.store.load();
  }

  protected acceptsPhotos(event: CoupleEvent): boolean {
    return event.features.includes('camera') || event.features.includes('gallery_upload');
  }
}
