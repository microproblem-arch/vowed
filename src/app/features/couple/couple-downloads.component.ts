import { ChangeDetectionStrategy, Component } from '@angular/core';
import { IconComponent } from '../../shared/ui/icon.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { SAMPLE_COUPLE_DASHBOARD } from './couple-sample';

/** Downloads of the album and wishes. Exports are not available yet, so the actions are disabled. */
@Component({
  selector: 'app-couple-downloads',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Downloads</h1>
      </div>
      <app-sample-badge label="Sample data" />
    </div>

    <div class="options">
      <section class="vw-pane box" aria-labelledby="photos-title">
        <span class="well"><app-icon name="album" [size]="22" /></span>
        <h2 id="photos-title">All guest photos</h2>
        <p class="muted">{{ stats.photos }} photos in full size, as one ZIP file.</p>
        <button class="vw-btn vw-btn--primary" type="button" disabled>Download photos</button>
      </section>
      <section class="vw-pane box" aria-labelledby="wishes-title">
        <span class="well"><app-icon name="wishes" [size]="22" /></span>
        <h2 id="wishes-title">Guest wishes</h2>
        <p class="muted">{{ stats.wishes }} wishes with guest names, as a printable PDF.</p>
        <button class="vw-btn vw-btn--primary" type="button" disabled>Download wishes</button>
      </section>
    </div>

    <p class="vw-pane note">
      Downloads open after the wedding and stay available until [retention end date]. Exports are
      not connected yet.
    </p>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .options {
        display: grid;
        gap: 16px;
        grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
      }

      .box {
        align-items: flex-start;
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 22px;
      }

      .well {
        align-items: center;
        background: var(--v-secondary);
        border-radius: 22px;
        color: var(--v-primary);
        display: flex;
        block-size: 44px;
        inline-size: 44px;
        justify-content: center;
      }

      p {
        margin: 0;
      }
    `,
  ],
})
export class CoupleDownloadsComponent {
  protected readonly stats = SAMPLE_COUPLE_DASHBOARD.stats;
}
