import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { eventDate } from '../../core/models/wedding-event.model';
import { MeterComponent } from '../../shared/ui/meter.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatCardComponent } from '../../shared/ui/stat-card.component';
import { SAMPLE_COUPLE_DASHBOARD, SELECTED_EVENT } from './couple-sample';

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole calendar days from today until `date`; negative once the date has passed. */
export function daysUntil(date: Date, today = new Date()): number {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((date.getTime() - start.getTime()) / DAY_MS);
}

@Component({
  selector: 'app-couple-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, MeterComponent, RouterLink, SampleBadgeComponent, StatCardComponent],
  templateUrl: './couple-dashboard.component.html',
  styleUrl: './couple-dashboard.component.scss',
})
export class CoupleDashboardComponent {
  private readonly auth = inject(AuthService);

  protected readonly accountName = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized' ? state.profile.fullName : '';
  });

  // SAMPLE: the selected event and its figures come from couple-sample.ts.
  protected readonly event = SELECTED_EVENT.event;
  protected readonly booking = SELECTED_EVENT.booking;
  protected readonly weddingDate = eventDate(this.event);
  protected readonly daysLeft = daysUntil(this.weddingDate);
  protected readonly stats = SAMPLE_COUPLE_DASHBOARD.stats;
  protected readonly setup = SAMPLE_COUPLE_DASHBOARD.setup;
  protected readonly setupDone = this.setup.filter((step) => step.done).length;
  protected readonly milestones = SAMPLE_COUPLE_DASHBOARD.milestones;
  protected readonly latestPhotos = SAMPLE_COUPLE_DASHBOARD.latestPhotos;
  protected readonly activity = SAMPLE_COUPLE_DASHBOARD.activity;

  protected percent(part: number, whole: number): number {
    return (part / whole) * 100;
  }
}
