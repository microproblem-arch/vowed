import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

const WARNING_PERCENT = 80;
const FULL_PERCENT = 100;

/**
 * Progress meter. `tone="auto"` turns amber at 80% and red at 100%, for Admin monitoring.
 * Use `tone="neutral"` for progress that is not a warning, such as guests who have joined.
 */
@Component({
  selector: 'app-meter',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: {
    role: 'progressbar',
    'aria-valuemin': '0',
    'aria-valuemax': '100',
    '[attr.aria-valuenow]': 'clamped()',
    '[attr.aria-label]': 'ariaLabel()',
    '[style.height.px]': 'height()',
    '[style.border-radius.px]': 'height() / 2',
  },
  template: `<span [style.width.%]="clamped()" [style.background]="colour()"></span>`,
  styles: `
    :host {
      background: rgb(48 59 45 / 0.1);
      display: block;
      overflow: hidden;
    }

    span {
      border-radius: inherit;
      display: block;
      height: 100%;
      transition: width 0.3s ease;
    }
  `,
})
export class MeterComponent {
  /** Percentage from 0 to 100. Values outside that range are clamped. */
  readonly value = input.required<number>();
  readonly height = input(8);
  readonly tone = input<'auto' | 'neutral'>('auto');
  readonly ariaLabel = input<string>();

  protected readonly clamped = computed(() =>
    Math.max(0, Math.min(FULL_PERCENT, Math.round(this.value()))),
  );
  protected readonly colour = computed(() => {
    const value = this.value();
    if (this.tone() === 'neutral' || value < WARNING_PERCENT) {
      return 'var(--v-primary)';
    }
    return value >= FULL_PERCENT ? 'var(--v-danger)' : 'var(--v-warning)';
  });
}
