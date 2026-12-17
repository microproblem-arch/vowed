import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { IconComponent } from './icon.component';

/** Dark olive banner shown wherever a booking's package is locked. */
@Component({
  selector: 'app-lock-banner',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <span class="well"><app-icon name="lock" [size]="20" /></span>
    <div>
      <div class="title">{{ title() }}</div>
      <div class="text"><ng-content /></div>
    </div>
  `,
  styles: `
    :host {
      align-items: flex-start;
      background: var(--v-primary);
      border-radius: 16px;
      color: var(--v-on-primary);
      display: flex;
      gap: 14px;
      padding: 16px 18px;
    }

    .well {
      align-items: center;
      background: rgb(247 243 233 / 0.14);
      border-radius: 20px;
      color: var(--v-accent);
      display: flex;
      flex: none;
      height: 40px;
      justify-content: center;
      width: 40px;
    }

    .title {
      font-size: 15px;
      font-weight: 600;
    }

    .text {
      color: var(--v-on-primary-muted);
      font-size: 13px;
      line-height: 1.5;
      margin-top: 2px;
    }
  `,
})
export class LockBannerComponent {
  readonly title = input.required<string>();
}
