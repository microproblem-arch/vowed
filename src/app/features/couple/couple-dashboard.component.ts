import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PortalIconComponent } from '../portal/portal-icon.component';
import { SAMPLE_DASHBOARD, SAMPLE_EVENT } from './couple-dashboard.sample';

type Tab = 'overview' | 'checklist';

const DAY_IN_MS = 24 * 60 * 60 * 1000;

function percent(part: number, whole: number): number {
  return whole > 0 ? Math.round((part / whole) * 100) : 0;
}

@Component({
  imports: [DatePipe, PortalIconComponent, RouterLink],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './couple-dashboard.component.html',
  styleUrl: './couple-dashboard.component.scss',
})
export class CoupleDashboardComponent {
  protected readonly event = SAMPLE_EVENT;
  protected readonly dashboard = SAMPLE_DASHBOARD;
  protected readonly tab = signal<Tab>('overview');
  protected readonly showAbout = signal(false);

  protected readonly daysUntilWedding = Math.max(
    0,
    Math.ceil((this.event.weddingDate.getTime() - new Date().setHours(0, 0, 0, 0)) / DAY_IN_MS),
  );
  protected readonly stepsDone = this.dashboard.checklist.filter((item) => item.done).length;
  protected readonly participation = percent(
    this.dashboard.photos.sharingGuests,
    this.dashboard.photos.openedGuests,
  );
  protected readonly storageUsed = percent(
    this.dashboard.storage.usedGb,
    this.dashboard.storage.totalGb,
  );
  protected readonly progress = [
    {
      label: 'Event setup',
      value: percent(this.stepsDone, this.dashboard.checklist.length),
      note: `${this.stepsDone} of ${this.dashboard.checklist.length} steps done`,
    },
    {
      label: 'Guest participation',
      value: this.participation,
      note: `${this.dashboard.photos.sharingGuests} of ${this.dashboard.photos.openedGuests} guests shared photos`,
    },
    {
      label: 'Wishes read',
      value: percent(this.dashboard.wishes.read, this.dashboard.wishes.count),
      note: `${this.dashboard.wishes.read} of ${this.dashboard.wishes.count} read`,
    },
  ];

  protected selectTab(tab: Tab, focus = false): void {
    this.tab.set(tab);
    if (focus) {
      document.getElementById(`tab-${tab}`)?.focus();
    }
  }

  // Arrow keys move between the two tabs, following the ARIA tabs pattern.
  protected onTabKeydown(event: KeyboardEvent): void {
    if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
      event.preventDefault();
      this.selectTab(this.tab() === 'overview' ? 'checklist' : 'overview', true);
    }
  }
}
