import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MeterComponent } from '../../shared/ui/meter.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatCardComponent } from '../../shared/ui/stat-card.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import {
  BOOKING_STATUS_CHIP,
  SAMPLE_ADMIN_DASHBOARD,
  SAMPLE_ADMIN_EVENTS,
  STORAGE_WATCH_PERCENT,
} from './admin-sample';

@Component({
  selector: 'app-admin-dashboard',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MeterComponent,
    RouterLink,
    SampleBadgeComponent,
    StatCardComponent,
    StatusChipComponent,
  ],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Dashboard</div>
        <h1>Dashboard</h1>
      </div>
      <div class="actions">
        <a class="vw-btn vw-btn--line" routerLink="../customers">View customers</a>
        <a class="vw-btn vw-btn--line" routerLink="../storage">Review storage</a>
        <a class="vw-btn vw-btn--primary" routerLink="../customers"> Create customer </a>
      </div>
    </div>
    <app-sample-badge label="Sample data · live once backend metrics exist" class="start" />

    <div class="stats">
      <app-stat-card
        label="Total customers"
        [value]="stats.customers"
        [sub]="stats.customersThisMonth + ' this month'"
      />
      <app-stat-card label="Total events" [value]="stats.events" sub="across all customers" />
      <app-stat-card label="Published events" [value]="stats.published" sub="guests can join" />
      <app-stat-card label="Upcoming events" [value]="stats.upcoming" sub="next 30 days" />
      <app-stat-card
        label="Storage used"
        [value]="stats.storageUsedGb + ' GB'"
        [sub]="'of ' + stats.storageAllocatedGb + ' GB allocated'"
      >
        <app-meter [value]="storagePercent" ariaLabel="Allocated storage used" />
      </app-stat-card>
    </div>

    <div class="cols">
      <section class="vw-card table-card wide">
        <div class="row table-title">
          <h2>Upcoming weddings</h2>
          <a routerLink="../events">All events</a>
        </div>
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th scope="col">Event</th>
                <th scope="col">Customer</th>
                <th scope="col">Date</th>
                <th scope="col">Status</th>
              </tr>
            </thead>
            <tbody>
              @for (event of upcoming; track event.id) {
                <tr>
                  <td>{{ event.eventName }}</td>
                  <td>{{ event.customer }}</td>
                  <td>{{ event.date }}</td>
                  <td class="status-cell">
                    <app-status-chip
                      [kind]="chip[event.status].kind"
                      [label]="chip[event.status].label"
                    />
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="vw-card box narrow">
        <div class="row">
          <h2>Needs attention</h2>
          <span class="count">{{ attention.length + 1 }} items</span>
        </div>
        @for (event of attention; track event.id) {
          <div class="attention">
            <div class="row small">
              <a [routerLink]="['../storage', event.id]">{{ event.eventName }} · storage</a>
              <span class="muted">
                {{ event.storagePercent }}% ·
                {{ event.storagePercent >= 90 ? 'limit soon' : 'watch' }}
              </span>
            </div>
            <app-meter [value]="event.storagePercent" [ariaLabel]="event.eventName + ' storage'" />
          </div>
        }
        <div class="row small">
          <span
            ><b>{{ followUp.customer }}</b> {{ followUp.note }}</span
          >
          <a routerLink="../customers">Open</a>
        </div>
      </section>
    </div>

    <div class="cols">
      <section class="vw-card table-card wide">
        <div class="row table-title">
          <h2>Recent customers</h2>
          <a routerLink="../customers">Customer directory</a>
        </div>
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th scope="col">Name</th>
                <th scope="col">Email</th>
                <th scope="col">Created</th>
              </tr>
            </thead>
            <tbody>
              @for (customer of recentCustomers; track customer.email) {
                <tr>
                  <td>{{ customer.name }}</td>
                  <td>{{ customer.email }}</td>
                  <td>{{ customer.created }}</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="vw-card box narrow">
        <h2>Recent activity</h2>
        <ul class="activity">
          @for (item of activity; track $index) {
            <li class="row small">
              <span
                >{{ item.action }} · <b>{{ item.subject }}</b></span
              >
              <span class="muted">{{ item.time }}</span>
            </li>
          }
        </ul>
      </section>
    </div>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .wide {
        flex: 999 1 520px;
        min-width: 0;
      }

      .narrow {
        flex: 1 1 300px;
      }

      .count {
        background: var(--v-warning-soft);
        border-radius: 999px;
        color: var(--v-warning);
        font-size: 12px;
        font-weight: 600;
        padding: 4px 10px;
      }

      .attention {
        display: flex;
        flex-direction: column;
        gap: 6px;
      }

      .activity {
        display: flex;
        flex-direction: column;
        gap: 12px;
        list-style: none;
        margin: 0;
        padding: 0;
      }

      a:not(.vw-btn) {
        color: var(--v-primary);
        font-size: 13px;
        font-weight: 600;
      }
    `,
  ],
})
export class AdminDashboardComponent {
  protected readonly stats = SAMPLE_ADMIN_DASHBOARD.stats;
  protected readonly storagePercent =
    (this.stats.storageUsedGb / this.stats.storageAllocatedGb) * 100;
  protected readonly upcoming = SAMPLE_ADMIN_EVENTS.filter((event) => event.status !== 'completed');
  protected readonly attention = SAMPLE_ADMIN_EVENTS.filter(
    (event) => event.storagePercent >= STORAGE_WATCH_PERCENT,
  );
  protected readonly followUp = SAMPLE_ADMIN_DASHBOARD.followUp;
  protected readonly recentCustomers = SAMPLE_ADMIN_DASHBOARD.recentCustomers;
  protected readonly activity = SAMPLE_ADMIN_DASHBOARD.activity;
  protected readonly chip = BOOKING_STATUS_CHIP;
}
