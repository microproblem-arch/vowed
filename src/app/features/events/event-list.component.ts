import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { EventErrorComponent } from './event-error.component';
import { EVENT_STAGE } from './event-feedback';
import {
  EVENT_PAGE_SIZE,
  EventService,
  type EventErrorKind,
  type EventFilter,
  type EventPage,
} from './event.service';

type ListState =
  | { status: 'loading' }
  | { status: 'loaded'; page: EventPage }
  | { status: 'error'; error: EventErrorKind };

/** Paid events of every customer, starting with the weddings closest to today. */
@Component({
  selector: 'app-event-list',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, EventErrorComponent, RouterLink, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Events</div>
        <h1>Events</h1>
      </div>
      <span class="muted small">
        Paid events only. Unpaid ones are under <a routerLink="/admin/bookings">Bookings</a>.
      </span>
    </div>
    <div class="actions" role="group" aria-label="Filter events by status">
      @for (option of filters; track option.label) {
        <button
          type="button"
          class="vw-tab"
          [attr.aria-pressed]="filter() === option.value"
          (click)="show(option.value)"
        >
          {{ option.label }}
        </button>
      }
    </div>
    @let current = state();
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading events…</p>
    } @else if (current.status === 'error') {
      <app-event-error
        title="Events could not be loaded"
        [error]="current.error"
        (reload)="load(pageIndex())"
      />
    } @else {
      <section class="vw-card table-card">
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Customer</th>
                <th scope="col">Wedding date</th>
                <th scope="col">Package</th>
                <th scope="col">Uploads end</th>
                <th scope="col">Album kept until</th>
                <th scope="col">Status</th>
                <th scope="col"><span class="vw-visually-hidden">Actions</span></th>
              </tr>
            </thead>
            <tbody>
              @for (item of current.page.events; track item.id) {
                <tr>
                  <td>
                    <b>{{ item.eventName }}</b>
                    <div class="vw-hint">{{ item.venueName }}</div>
                  </td>
                  <td>{{ item.customerName }}</td>
                  <td>{{ item.eventDate | date: 'd MMM y' }}</td>
                  <td>{{ item.packageName }}</td>
                  <td>{{ item.uploadsEndOn | date: 'd MMM y' }}</td>
                  <td>{{ item.retentionEndsOn | date: 'd MMM y' }}</td>
                  <td class="status-cell">
                    <app-status-chip
                      [kind]="stages[item.stage].kind"
                      [label]="stages[item.stage].label"
                    />
                  </td>
                  <td>
                    <a [routerLink]="item.id" [attr.aria-label]="'Open ' + item.eventName">Open</a>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="8" class="muted">No events here.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
      @if (pageIndex() > 0 || current.page.hasNextPage) {
        <nav class="actions" aria-label="Event pages">
          <button
            type="button"
            class="vw-btn vw-btn--line"
            [disabled]="pageIndex() === 0"
            (click)="load(pageIndex() - 1)"
          >
            Previous
          </button>
          <button
            type="button"
            class="vw-btn vw-btn--line"
            [disabled]="!current.page.hasNextPage"
            (click)="load(pageIndex() + 1)"
          >
            Next
          </button>
        </nav>
      }
    }
  `,
  styles: [ADMIN_PAGE_STYLES, 'table { min-width: 900px; } p { margin: 0; }'],
})
export class EventListComponent {
  private readonly events = inject(EventService);
  private latestRequest = 0;

  protected readonly filters: readonly { value: EventFilter | null; label: string }[] = [
    { value: 'current', label: 'Current' },
    { value: 'draft', label: 'Not published' },
    { value: 'published', label: 'Published' },
    { value: 'ended', label: 'Ended' },
    { value: 'cancelled', label: 'Cancelled' },
    { value: null, label: 'All' },
  ];
  protected readonly filter = signal<EventFilter | null>('current');
  protected readonly pageIndex = signal(0);
  protected readonly state = signal<ListState>({ status: 'loading' });
  protected readonly stages = EVENT_STAGE;

  constructor() {
    void this.load(0);
  }

  protected show(filter: EventFilter | null): void {
    this.filter.set(filter);
    void this.load(0);
  }

  protected async load(pageIndex: number): Promise<void> {
    const request = ++this.latestRequest;
    this.pageIndex.set(pageIndex);
    this.state.set({ status: 'loading' });
    const result = await this.events.listEvents(this.filter(), pageIndex * EVENT_PAGE_SIZE);
    if (request !== this.latestRequest) {
      return; // Another filter or page replaced this one.
    }
    this.state.set(
      result.ok
        ? { status: 'loaded', page: result.value }
        : { status: 'error', error: result.error },
    );
  }
}
