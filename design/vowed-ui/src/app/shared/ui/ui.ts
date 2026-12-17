import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

/** "Sample" badge. Show it on every value that comes from sample-data.ts. */
@Component({
  selector: 'vw-sample',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ label() }}`,
  styles: `:host{display:inline-block;padding:3px 8px;border-radius:6px;background:var(--v-accent-soft);
    color:var(--v-accent-ink);font-size:11px;font-weight:600;letter-spacing:.04em;white-space:nowrap}`,
})
export class SampleBadge {
  readonly label = input('Sample');
}

export type StatusKind =
  | 'active' | 'hidden' | 'draft' | 'live' | 'locked' | 'completed' | 'recommended'
  | 'healthy' | 'running-low' | 'full';

const STATUS: Record<StatusKind, { label: string; bg: string; fg: string }> = {
  active: { label: 'Active', bg: 'var(--v-success-soft)', fg: 'var(--v-primary)' },
  hidden: { label: 'Hidden', bg: 'var(--v-secondary)', fg: 'var(--v-text-muted)' },
  draft: { label: 'Draft', bg: 'var(--v-accent-soft)', fg: 'var(--v-accent-ink)' },
  live: { label: 'Live', bg: 'var(--v-success-soft)', fg: 'var(--v-primary)' },
  locked: { label: 'Locked', bg: 'var(--v-secondary)', fg: 'var(--v-primary)' },
  completed: { label: 'Completed', bg: 'var(--v-secondary)', fg: 'var(--v-text-muted)' },
  recommended: { label: 'Recommended', bg: 'var(--v-success-soft)', fg: 'var(--v-primary)' },
  healthy: { label: 'Healthy', bg: 'var(--v-success-soft)', fg: 'var(--v-primary)' },
  'running-low': { label: 'Running low', bg: 'var(--v-warning-soft)', fg: 'var(--v-warning)' },
  full: { label: 'Full', bg: 'var(--v-danger-soft)', fg: 'var(--v-danger)' },
};

/** Status chip. Colour is never the only signal: the label is always shown. */
@Component({
  selector: 'vw-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { '[style.background]': 'meta().bg', '[style.color]': 'meta().fg' },
  template: `<span aria-hidden="true">●</span> {{ label() ?? meta().label }}`,
  styles: `:host{display:inline-flex;align-items:center;gap:6px;padding:4px 10px;border-radius:999px;
    font-size:12px;font-weight:600;white-space:nowrap}`,
})
export class StatusChip {
  readonly kind = input.required<StatusKind>();
  readonly label = input<string>();
  protected readonly meta = computed(() => STATUS[this.kind()]);
}

/**
 * Progress meter. tone="auto" turns amber at 80% and red at 100% (admin monitoring).
 * Use tone="neutral" for couple-facing progress that is not a warning (e.g. guests joined).
 */
@Component({
  selector: 'vw-meter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'progressbar', '[attr.aria-valuenow]': 'clamped()', 'aria-valuemin': '0', 'aria-valuemax': '100',
    '[attr.aria-label]': 'ariaLabel()', '[style.height.px]': 'height()', '[style.border-radius.px]': 'height() / 2' },
  template: `<span [style.width.%]="clamped()" [style.background]="colour()"></span>`,
  styles: `:host{display:block;background:rgba(48,59,45,.1);overflow:hidden}
    span{display:block;height:100%;border-radius:inherit;transition:width .3s ease}`,
})
export class Meter {
  readonly value = input.required<number>();
  readonly height = input(8);
  readonly tone = input<'auto' | 'neutral'>('auto');
  readonly ariaLabel = input<string>();
  protected readonly clamped = computed(() => Math.max(0, Math.min(100, Math.round(this.value()))));
  protected readonly colour = computed(() => {
    if (this.tone() === 'neutral') return 'var(--v-primary)';
    const v = this.value();
    return v >= 100 ? 'var(--v-danger)' : v >= 80 ? 'var(--v-warning)' : 'var(--v-primary)';
  });
}

/** Stat card: label, big serif value, sub line, optional projected content (e.g. a meter). */
@Component({
  selector: 'vw-stat',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'vw-card' },
  template: `
    <div class="label">{{ label() }}</div>
    <div class="value vw-serif">{{ value() }}</div>
    @if (sub()) { <div class="sub">{{ sub() }}</div> }
    <ng-content />`,
  styles: `:host{padding:16px 18px;display:flex;flex-direction:column;gap:4px}
    .label{font-size:13px;color:var(--v-text-muted)}
    .value{font-size:34px;font-weight:600;line-height:1.05}
    .sub{font-size:12px;color:var(--v-text-subtle)}`,
})
export class StatCard {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly sub = input<string>();
}

/** Dark olive banner used wherever a booking's capacity is locked. */
@Component({
  selector: 'vw-lock-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [],
  template: `
    <span class="well" aria-hidden="true">
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"
        stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>
    </span>
    <div><div class="title">{{ title() }}</div><div class="text"><ng-content /></div></div>`,
  styles: `:host{display:flex;gap:14px;align-items:flex-start;padding:16px 18px;border-radius:16px;
      background:var(--v-primary);color:var(--v-on-primary)}
    .well{flex:none;width:40px;height:40px;border-radius:20px;background:rgba(247,243,233,.14);
      display:flex;align-items:center;justify-content:center;color:var(--v-accent)}
    .title{font-size:15px;font-weight:600}
    .text{font-size:13px;line-height:1.5;color:var(--v-on-primary-muted);margin-top:2px}`,
})
export class LockBanner {
  readonly title = input.required<string>();
}
