import { ChangeDetectionStrategy, Component, input } from '@angular/core';

/** "Sample" badge. Show it on every value that still comes from sample data. */
@Component({
  selector: 'app-sample-badge',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `{{ label() }}`,
  styles: `
    :host {
      background: var(--v-accent-soft);
      border-radius: 6px;
      color: var(--v-accent-ink);
      display: inline-block;
      font-size: 11px;
      font-weight: 600;
      letter-spacing: 0.04em;
      padding: 3px 8px;
      white-space: nowrap;
    }
  `,
})
export class SampleBadgeComponent {
  readonly label = input('Sample');
}
