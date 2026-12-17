import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { SAMPLE_GUEST_WISHES } from './couple-sample';

/** Written wishes and doa from guests of the selected event. */
@Component({
  selector: 'app-couple-wishes',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Guest wishes</h1>
      </div>
      <app-sample-badge label="Sample wishes" />
    </div>

    @if (wishes.length) {
      <ul class="wishes">
        @for (wish of wishes; track $index) {
          <li class="vw-pane wish">
            <blockquote class="vw-serif">“{{ wish.message }}”</blockquote>
            <div class="row">
              <b>{{ wish.guestName }}</b>
              <span class="vw-hint">{{ wish.time }}</span>
            </div>
          </li>
        }
      </ul>
    } @else {
      <p class="vw-pane note">No wishes yet. They appear here as guests write them.</p>
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .wishes {
        columns: 2 320px;
        column-gap: 16px;
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .wish {
        break-inside: avoid;
        display: flex;
        flex-direction: column;
        gap: 12px;
        margin-block-end: 16px;
        padding: 20px 22px;
      }

      blockquote {
        font-size: 21px;
        line-height: 1.35;
        margin: 0;
      }

      .row {
        font-size: 14px;
      }

      .note {
        margin: 0;
      }
    `,
  ],
})
export class CoupleWishesComponent {
  protected readonly wishes = SAMPLE_GUEST_WISHES;
}
