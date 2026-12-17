import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { BookingStatus } from '../../core/models/booking.model';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BOOKING_STATUS_CHIP, SAMPLE_ADMIN_EVENTS } from './admin-sample';

type EventFilter = 'all' | BookingStatus;

/** Every event booking across customers, filterable by status. */
@Component({
  selector: 'app-admin-events',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink, SampleBadgeComponent, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Events</div>
        <h1>Events</h1>
      </div>
      <app-sample-badge label="Sample data · live once events are stored" />
    </div>

    <div class="filters" role="group" aria-label="Filter events by status">
      @for (filter of filters; track filter.value) {
        <button
          class="vw-tab"
          type="button"
          [attr.aria-pressed]="selected() === filter.value"
          (click)="selected.set(filter.value)"
        >
          {{ filter.label }} ({{ count(filter.value) }})
        </button>
      }
    </div>

    <section class="vw-card table-card">
      <div class="scroll">
        <table class="vw-table">
          <thead>
            <tr>
              <th scope="col">Event</th>
              <th scope="col">Customer</th>
              <th scope="col">Date</th>
              <th scope="col">Package</th>
              <th scope="col">Status</th>
              <th scope="col"><span class="vw-visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            @for (event of visible(); track event.id) {
              <tr>
                <td>{{ event.eventName }}</td>
                <td>{{ event.customer }}</td>
                <td>{{ event.date }}</td>
                <td>{{ event.packageName }}</td>
                <td class="status-cell">
                  <app-status-chip
                    [kind]="chip[event.status].kind"
                    [label]="chip[event.status].label"
                  />
                </td>
                <td><a [routerLink]="['../storage', event.id]">Storage</a></td>
              </tr>
            } @empty {
              <tr>
                <td colspan="6" class="muted">No events with this status.</td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </section>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .filters {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      a:not(.vw-btn) {
        color: var(--v-primary);
        font-weight: 600;
      }
    `,
  ],
})
export class AdminEventsComponent {
  protected readonly filters: { value: EventFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'published', label: 'Published' },
    { value: 'draft', label: 'Draft' },
    { value: 'completed', label: 'Completed' },
  ];
  protected readonly selected = signal<EventFilter>('all');
  protected readonly visible = computed(() =>
    SAMPLE_ADMIN_EVENTS.filter(
      (event) => this.selected() === 'all' || event.status === this.selected(),
    ),
  );
  protected readonly chip = BOOKING_STATUS_CHIP;

  protected count(filter: EventFilter): number {
    return SAMPLE_ADMIN_EVENTS.filter((event) => filter === 'all' || event.status === filter)
      .length;
  }
}
