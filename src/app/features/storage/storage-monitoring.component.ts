import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterLink } from '@angular/router';
import { MeterComponent } from '../../shared/ui/meter.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatCardComponent } from '../../shared/ui/stat-card.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

interface EventUsage {
  id: string;
  event: string;
  packageName: string;
  allocatedGb: number;
  usedGb: number;
  live: boolean;
}

/** Usage at or above this percentage puts an event on the watch list. */
const WATCH_PERCENT = 80;

/** Internal storage monitoring. Couples never see these figures. */
@Component({
  selector: 'app-storage-monitoring',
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
        <div class="crumbs">Admin / Storage</div>
        <h1>Storage monitoring</h1>
      </div>
    </div>
    <div class="row">
      <span class="muted">Internal monitoring only. Couples never see storage figures.</span>
      <app-sample-badge label="Sample data · live once storage reporting exists" />
    </div>
    <div class="stats">
      <app-stat-card label="Allocated to events" value="640 GB" sub="sum of internal allocations" />
      <app-stat-card label="Used by guest uploads" value="214 GB" sub="33% of allocated">
        <app-meter [value]="33" ariaLabel="Allocated storage used" />
      </app-stat-card>
      <app-stat-card
        label="Physical files stored"
        value="231 GB"
        sub="uploads + thumbnails on the server"
      />
      <app-stat-card label="Live events" value="18" sub="capacity locked" />
      <app-stat-card label="Draft bookings" value="5" sub="allocation still editable" />
    </div>
    <div class="cols">
      <section class="vw-card box watch">
        <div class="row">
          <h2>Watch list</h2>
          <span class="warning">{{ watchList.length }} above {{ watchPercent }}%</span>
        </div>
        @for (item of watchList; track item.id) {
          <div class="watch-item">
            <div class="row small">
              <a [routerLink]="item.id">{{ item.event }}</a>
              <span class="vw-hint">{{ item.packageName }}</span>
            </div>
            <div class="small percent">
              {{ item.usedGb }} / {{ item.allocatedGb }} GB · {{ percent(item) }}% · running low
            </div>
            <app-meter [value]="percent(item)" [ariaLabel]="'Storage used by ' + item.event" />
          </div>
        }
        <span class="vw-hint">
          Live allocations are locked. Use this to spot unusual uploads and to tune future package
          allocations.
        </span>
      </section>
      <section class="vw-card table-card usage">
        <h2 class="table-title">Usage by event</h2>
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th>Event</th>
                <th>Customer</th>
                <th>Package</th>
                <th>Allocated</th>
                <th>Used</th>
                <th>Usage</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              @for (item of events; track item.id) {
                <tr>
                  <td>
                    <b
                      ><a [routerLink]="item.id">{{ item.event }}</a></b
                    >
                  </td>
                  <td>[Customer]</td>
                  <td>{{ item.packageName }}</td>
                  <td>{{ item.allocatedGb }} GB</td>
                  <td>{{ item.usedGb }} GB</td>
                  <td class="meter-cell">
                    <app-meter
                      [value]="percent(item)"
                      [ariaLabel]="'Storage used by ' + item.event"
                    />
                  </td>
                  <td class="status-cell">
                    @if (item.live) {
                      <app-status-chip kind="live" /> <app-status-chip kind="locked" />
                    } @else {
                      <app-status-chip kind="draft" />
                    }
                  </td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </section>
    </div>
    <p class="vw-hint">
      “Allocated” is set by Dua Dara per event. “Physical files stored” is what the server actually
      holds, including thumbnails, so the two differ.
    </p>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .stats {
        grid-template-columns: repeat(auto-fit, minmax(190px, 1fr));
      }

      .watch {
        flex: 1 1 380px;
        padding: 16px 20px;
      }

      .usage {
        flex: 2 1 520px;
        min-width: 0;
      }

      .warning {
        background: var(--v-warning-soft);
        border-radius: 999px;
        color: var(--v-warning);
        font-size: 12px;
        font-weight: 600;
        padding: 4px 10px;
      }

      .watch-item {
        border-bottom: 1px solid rgb(48 59 45 / 0.08);
        display: flex;
        flex-direction: column;
        gap: 4px;
        padding: 10px 0;
      }

      .percent {
        color: var(--v-warning);
        font-weight: 600;
        text-align: right;
      }

      .meter-cell {
        min-width: 160px;
      }
    `,
  ],
})
export class StorageMonitoringComponent {
  protected readonly watchPercent = WATCH_PERCENT;
  // SAMPLE: replace with storage reporting from the backend.
  protected readonly events: readonly EventUsage[] = [
    {
      id: 'b11',
      event: '[Event] · Resepsi',
      packageName: 'Classic',
      allocatedGb: 15,
      usedGb: 13.1,
      live: true,
    },
    {
      id: 'b12',
      event: '[Event] · Akad',
      packageName: 'Intimate',
      allocatedGb: 4,
      usedGb: 3.5,
      live: true,
    },
    {
      id: 'b13',
      event: '[Event] · Bertandang',
      packageName: 'Grand',
      allocatedGb: 45,
      usedGb: 39,
      live: true,
    },
    {
      id: 'b2',
      event: '[Event] · Sanding',
      packageName: 'Classic',
      allocatedGb: 15,
      usedGb: 9.4,
      live: true,
    },
    {
      id: 'b14',
      event: '[Event] · Majlis',
      packageName: 'Grand',
      allocatedGb: 45,
      usedGb: 22.6,
      live: true,
    },
    {
      id: 'b3',
      event: '[Event] · Tandang',
      packageName: 'Grand',
      allocatedGb: 45,
      usedGb: 0,
      live: false,
    },
  ];
  protected readonly watchList = this.events.filter((item) => this.percent(item) >= WATCH_PERCENT);

  protected percent(item: Pick<EventUsage, 'usedGb' | 'allocatedGb'>): number {
    return Math.round((item.usedGb / item.allocatedGb) * 100);
  }
}
