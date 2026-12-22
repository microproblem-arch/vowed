import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type StatusKind =
  | 'active'
  | 'hidden'
  | 'inactive'
  | 'draft'
  | 'live'
  | 'locked'
  | 'completed'
  | 'recommended'
  | 'healthy'
  | 'running-low'
  | 'full';

const STATUS: Record<StatusKind, { label: string; background: string; colour: string }> = {
  active: { label: 'Active', background: 'var(--v-success-soft)', colour: 'var(--v-primary)' },
  hidden: { label: 'Hidden', background: 'var(--v-secondary)', colour: 'var(--v-text-muted)' },
  inactive: {
    label: 'Inactive',
    background: 'var(--v-danger-soft)',
    colour: 'var(--v-danger)',
  },
  draft: { label: 'Draft', background: 'var(--v-accent-soft)', colour: 'var(--v-accent-ink)' },
  live: { label: 'Live', background: 'var(--v-success-soft)', colour: 'var(--v-primary)' },
  locked: { label: 'Locked', background: 'var(--v-secondary)', colour: 'var(--v-primary)' },
  completed: {
    label: 'Completed',
    background: 'var(--v-secondary)',
    colour: 'var(--v-text-muted)',
  },
  recommended: {
    label: 'Recommended',
    background: 'var(--v-success-soft)',
    colour: 'var(--v-primary)',
  },
  healthy: { label: 'Healthy', background: 'var(--v-success-soft)', colour: 'var(--v-primary)' },
  'running-low': {
    label: 'Running low',
    background: 'var(--v-warning-soft)',
    colour: 'var(--v-warning)',
  },
  full: { label: 'Full', background: 'var(--v-danger-soft)', colour: 'var(--v-danger)' },
};

/** Status chip. Colour is never the only signal: the label is always shown. */
@Component({
  selector: 'app-status-chip',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.background]': 'meta().background', '[style.color]': 'meta().colour' },
  template: `<span aria-hidden="true">●</span> {{ label() ?? meta().label }}`,
  styles: `
    :host {
      align-items: center;
      border-radius: 999px;
      display: inline-flex;
      font-size: 12px;
      font-weight: 600;
      gap: 6px;
      padding: 4px 10px;
      white-space: nowrap;
    }
  `,
})
export class StatusChipComponent {
  readonly kind = input.required<StatusKind>();
  readonly label = input<string>();
  protected readonly meta = computed(() => STATUS[this.kind()]);
}
