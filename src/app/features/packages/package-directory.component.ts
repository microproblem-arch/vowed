import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { PACKAGE_ERROR_MESSAGES, formatPrintedInvitations } from './package-feedback';
import {
  PackageService,
  type Package,
  type PackageErrorKind,
  type PackageStatus,
} from './package.service';

type PackageFilter = 'all' | PackageStatus;

type DirectoryState =
  | { status: 'loading' }
  | { status: 'loaded'; packages: Package[] }
  | { status: 'error'; error: PackageErrorKind };

@Component({
  selector: 'app-package-directory',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink, StatusChipComponent],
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
        <b>One package = one event.</b> Each booking keeps its own copy of the package, so changes
        here never affect events that were already sold.
      </span>
    </div>
    @if (savedName) {
      <p class="vw-card info" role="status">
        <span
          ><b>{{ savedName }}</b> was saved.</span
        >
      </p>
    }
    @let current = state();
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading packages…</p>
    } @else if (current.status === 'error') {
      <div class="vw-card box" role="alert">
        <h2>Packages could not be loaded</h2>
        <p class="muted">{{ errorMessages[current.error] }}</p>
        @if (current.error === 'signed-out') {
          <a class="vw-btn vw-btn--line start" routerLink="/login">Log in again</a>
        } @else if (current.error !== 'forbidden') {
          <button type="button" class="vw-btn vw-btn--line start" (click)="load()">
            Try again
          </button>
        }
      </div>
    } @else if (current.packages.length === 0) {
      <div class="vw-card box">
        <h2>No packages yet</h2>
        <p class="muted">Create a package before booking an event for a customer.</p>
      </div>
    } @else {
      <div class="cards">
        @for (item of current.packages; track item.id) {
          <div class="vw-card package-card">
            <div class="row">
              <span class="vw-serif package-name">{{ item.name }}</span>
              <app-status-chip [kind]="item.status" />
            </div>
            <div class="muted small">
              @if (item.recommendedFor) {
                {{ item.recommendedFor }} ·
              }
              uploads for {{ item.uploadDays }} days · kept for {{ item.retentionDays }} days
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
        </div>
        <div class="scroll">
          <table class="vw-table">
            <thead>
              <tr>
                <th>Package</th>
                <th>Price per event</th>
                <th>Recommended for</th>
                <th>Guest uploads</th>
                <th>Album kept</th>
                <th>Printed</th>
                <th>Storage limit</th>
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
                  <td>{{ item.recommendedFor }}</td>
                  <td>{{ item.uploadDays }} days</td>
                  <td>{{ item.retentionDays }} days</td>
                  <td>{{ formatPrintedInvitations(item.printedInvitations) }}</td>
                  <td>{{ item.storageGb }} GB</td>
                  <td><app-status-chip [kind]="item.status" /></td>
                  <td>
                    <a [routerLink]="item.id" [attr.aria-label]="'Edit ' + item.name">Edit</a>
                  </td>
                </tr>
              } @empty {
                <tr>
                  <td colspan="9" class="muted">No packages with this status.</td>
                </tr>
              }
            </tbody>
          </table>
        </div>
      </div>
      <p class="vw-hint">
        Guest uploads and album retention count from the event date. The storage limit applies to
        all photos of an event together, and customers see it before they book.
      </p>
    }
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
        min-width: 860px;
      }

      p {
        margin: 0;
      }
    `,
  ],
})
export class PackageDirectoryComponent {
  private readonly packages = inject(PackageService);

  protected readonly state = signal<DirectoryState>({ status: 'loading' });
  protected readonly errorMessages = PACKAGE_ERROR_MESSAGES;
  /** Set by the edit page for this navigation only, so a reload does not repeat the message. */
  protected readonly savedName: string | undefined =
    inject(Router).currentNavigation()?.extras.state?.['savedPackageName'];
  protected readonly filters: readonly { value: PackageFilter; label: string }[] = [
    { value: 'all', label: 'All' },
    { value: 'active', label: 'Active' },
    { value: 'hidden', label: 'Hidden' },
    { value: 'inactive', label: 'Inactive' },
  ];
  protected readonly filter = signal<PackageFilter>('all');
  protected readonly shown = computed(() => {
    const state = this.state();
    const filter = this.filter();
    return state.status === 'loaded'
      ? state.packages.filter((item) => filter === 'all' || item.status === filter)
      : [];
  });
  protected readonly formatRm = formatRm;
  protected readonly formatPrintedInvitations = formatPrintedInvitations;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.packages.listPackages();
    this.state.set(
      result.ok
        ? { status: 'loaded', packages: result.value }
        : { status: 'error', error: result.error },
    );
  }
}
