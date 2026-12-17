import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { SAMPLE_PACKAGES } from '../../core/data/sample-bookings';
import { PackageStatus, formatRm } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

type PackageFilter = 'all' | PackageStatus;

@Component({
  selector: 'app-package-directory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, SampleBadgeComponent, StatusChipComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Packages</div>
        <h1>Packages</h1>
      </div>
      <a routerLink="new" class="vw-btn vw-btn--primary">
        <app-icon name="plus" [size]="18" />Create package
      </a>
    </div>
    <div class="vw-card info">
      <app-icon name="info" [size]="20" />
      <span>
        <b>One package = one event.</b> Each booking gets its own guest capacity, photo allowance
        and retention. Capacity locks when the couple publishes the event.
      </span>
    </div>
    <div class="cards">
      @for (item of packages; track item.id) {
        <div class="vw-card package-card">
          <div class="row">
            <span class="vw-serif package-name">{{ item.name }}</span>
            <app-status-chip [kind]="item.status" />
          </div>
          <div class="muted small">
            Up to {{ item.guestCapacity.toLocaleString() }} guests ·
            {{ item.photosPerGuest }} photos each · {{ item.retentionMonths }} months
          </div>
        </div>
      }
    </div>
    <div class="vw-card table-card">
      <div class="row filter-row">
        <div class="actions" role="group" aria-label="Filter packages">
          @for (option of filters; track option.value) {
            <button
              type="button"
              class="vw-tab"
              [attr.aria-pressed]="filter() === option.value"
              (click)="filter.set(option.value)"
            >
              {{ option.label }}
            </button>
          }
        </div>
        <app-sample-badge label="Sample packages, prices and limits · not final" />
      </div>
      <div class="scroll">
        <table class="vw-table">
          <thead>
            <tr>
              <th>Package</th>
              <th>Price per event</th>
              <th>Guest capacity</th>
              <th>Photos / guest</th>
              <th>Retention</th>
              <th>Internal allocation</th>
              <th>Status</th>
              <th><span class="vw-visually-hidden">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            @for (item of shown(); track item.id) {
              <tr>
                <td>
                  <b>{{ item.name }}</b>
                  <div class="vw-hint">{{ item.description }}</div>
                </td>
                <td>{{ formatRm(item.priceSen) }}</td>
                <td>Up to {{ item.guestCapacity.toLocaleString() }}</td>
                <td>{{ item.photosPerGuest }}</td>
                <td>{{ item.retentionMonths }} months</td>
                <td class="muted">{{ item.internalStorageGb }} GB</td>
                <td><app-status-chip [kind]="item.status" /></td>
                <td>
                  <a [routerLink]="item.id" [attr.aria-label]="'Edit ' + item.name">Edit</a>
                </td>
              </tr>
            }
          </tbody>
        </table>
      </div>
    </div>
    <p class="vw-hint">
      Internal allocation is for Dua Dara’s planning only and is never shown or sold to couples.
      Changing a package never changes events that are already published.
    </p>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .cards {
        display: grid;
        gap: 12px;
        grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      }

      .package-card {
        display: flex;
        flex-direction: column;
        gap: 6px;
        padding: 18px;
      }

      .package-name {
        font-size: 24px;
        font-weight: 600;
      }

      .filter-row {
        padding: 10px 0;
      }

      table {
        min-width: 980px;
      }
    `,
  ],
})
export class PackageDirectoryComponent {
  protected readonly packages = SAMPLE_PACKAGES;
  protected readonly filters: readonly { value: PackageFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'hidden', label: 'Hidden' },
  ];
  protected readonly filter = signal<PackageFilter>('all');
  protected readonly shown = computed(() => {
    const filter = this.filter();
    return filter === 'all'
      ? this.packages
      : this.packages.filter((item) => item.status === filter);
  });
  protected readonly formatRm = formatRm;
}
