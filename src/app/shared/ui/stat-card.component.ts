import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** Stat card: label, large serif value, optional sub line and projected content such as a meter. */
@Component({
  selector: 'app-stat-card',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'vw-card' },
  template: `
    <div class="label">{{ label() }}</div>
    <div class="value vw-serif">{{ value() }}</div>
    @if (sub()) {
      <div class="sub">{{ sub() }}</div>
    }
    <ng-content />
  `,
  styles: `
    :host {
      display: flex;
      flex-direction: column;
      gap: 4px;
      padding: 16px 18px;
    }

    .label {
      color: var(--v-text-muted);
      font-size: 13px;
    }

    .value {
      font-size: 34px;
      font-weight: 600;
      line-height: 1.05;
    }

    .sub {
      color: var(--v-text-subtle);
      font-size: 12px;
    }
  `,
})
export class StatCardComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly sub = input<string>();
}
