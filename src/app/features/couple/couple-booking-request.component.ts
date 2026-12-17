import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../shared/ui/icon.component';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** Step 3 of a new event booking request: expected attendance. The other steps are not built. */
@Component({
  selector: 'app-couple-booking-request',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent, RouterLink, SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">New booking request · step 3 of 5</div>
        <h1>Tell us about your event</h1>
      </div>
      <app-sample-badge />
    </div>
    <ol class="steps" aria-label="Progress">
      @for (step of steps; track step) {
        <li [class.done]="$index <= 2" [attr.aria-current]="$index === 2 ? 'step' : null">
          {{ $index + 1 }} · {{ step }}
        </li>
      }
    </ol>
    <div class="cols">
      <form class="vw-pane wide card">
        <div>
          <div class="question">How many guests are you expecting?</div>
          <p class="muted">
            A rough number is fine. Dua Dara uses it to recommend the right package for this event.
          </p>
        </div>
        <label class="vw-field">
          Expected attendance
          <input
            class="vw-input big"
            type="number"
            min="1"
            name="attendance"
            [ngModel]="attendance()"
            (ngModelChange)="attendance.set(+$event)"
          />
        </label>
        <div class="quick" role="group" aria-label="Quick picks">
          @for (pick of quickPicks; track pick) {
            <button
              type="button"
              class="vw-tab"
              [attr.aria-pressed]="attendance() === pick"
              (click)="attendance.set(pick)"
            >
              {{ pick === 1000 ? '1,000+' : pick }}
            </button>
          }
        </div>
        <div class="info">
          <app-icon name="info" [size]="22" />
          <span>
            <b>Each event is booked on its own.</b> Having a nikah and a sanding? Send a request for
            each. Every event gets its own package, guest capacity and album.
          </span>
        </div>
        <div class="actions">
          <a routerLink=".." class="vw-btn vw-btn--line">Back</a>
          <button type="button" class="vw-btn vw-btn--primary" disabled>Continue</button>
        </div>
      </form>
      <div class="narrow">
        <div class="vw-pane next">
          <div class="vw-eyebrow">What happens next</div>
          @for (item of nextSteps; track item.title) {
            <div class="next-item">
              <span class="number" [class.first]="$first">{{ $index + 1 }}</span>
              <div>
                <b>{{ item.title }}</b>
                <div class="vw-hint">{{ item.detail }}</div>
              </div>
            </div>
          }
        </div>
        <div class="vw-pane note">
          Nothing is charged here. New customers send the same details through the enquiry form on
          the website.
        </div>
      </div>
    </div>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .steps {
        display: flex;
        gap: 10px;
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .steps li {
        border-top: 4px solid rgb(48 59 45 / 0.14);
        color: var(--v-text-subtle);
        flex: 1;
        font-size: 12px;
        padding-top: 8px;
      }

      .steps li.done {
        border-color: var(--v-primary);
        color: var(--v-text);
      }

      .steps li[aria-current] {
        font-weight: 600;
      }

      .card {
        display: flex;
        flex-direction: column;
        gap: 18px;
        padding: 26px;
      }

      .question {
        font-family: var(--v-font-serif);
        font-size: 30px;
      }

      p {
        font-size: 14px;
        margin: 4px 0 0;
      }

      .big {
        font-size: 20px;
        height: 54px;
        max-width: 260px;
      }

      .quick {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .info {
        background: var(--v-secondary);
        border-radius: 14px;
        color: var(--v-text-muted);
        display: flex;
        font-size: 14px;
        gap: 12px;
        line-height: 1.5;
        padding: 16px;
      }

      .info app-icon {
        color: var(--v-accent-deep);
      }

      .info b {
        color: var(--v-text);
      }

      .actions {
        display: flex;
        justify-content: space-between;
      }

      .next {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 22px;
      }

      .next-item {
        display: flex;
        font-size: 14px;
        gap: 12px;
      }

      .number.first {
        background: var(--v-primary);
        color: var(--v-on-primary);
      }
    `,
  ],
})
export class CoupleBookingRequestComponent {
  protected readonly attendance = signal(480);
  protected readonly quickPicks = [150, 300, 500, 800, 1000];
  protected readonly steps = ['Event', 'Date & venue', 'Expected guests', 'Features', 'Send'];
  protected readonly nextSteps = [
    {
      title: 'You send your requirements',
      detail: 'Event, date, expected guests and the features you want.',
    },
    {
      title: 'Dua Dara recommends a package',
      detail: 'Matched to your guest numbers. We’ll explain what’s included.',
    },
    { title: 'Confirm and pay', detail: 'Payment is arranged and confirmed manually by our team.' },
    {
      title: 'Your event is set up',
      detail: 'With its own guest capacity, photo allowance and album.',
    },
  ];
}
