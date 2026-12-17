import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { SELECTED_EVENT } from './couple-sample';

/** Guest-facing switches for the selected event, read-only until the event backend exists. */
@Component({
  selector: 'app-couple-event-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Event settings</h1>
      </div>
      <app-sample-badge label="Sample · read only" />
    </div>

    <section class="vw-pane box" aria-labelledby="guests-title">
      <h2 id="guests-title">Guests</h2>
      @for (setting of settings; track setting.label) {
        <label class="setting">
          <span>
            <b>{{ setting.label }}</b>
            <span class="vw-hint">{{ setting.detail }}</span>
          </span>
          <input type="checkbox" role="switch" [checked]="setting.on" disabled />
        </label>
      }
    </section>

    <p class="vw-pane note">
      Changing these settings is not connected yet. Contact Dua Dara if you need a change before
      your wedding.
    </p>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .box {
        display: flex;
        flex-direction: column;
        padding: 20px 22px;
      }

      .setting {
        align-items: center;
        border-block-end: 1px solid rgb(48 59 45 / 0.08);
        display: flex;
        gap: 16px;
        justify-content: space-between;
        padding: 14px 0;
      }

      .setting:last-child {
        border-block-end: 0;
      }

      .setting > span {
        display: flex;
        flex-direction: column;
        font-size: 14px;
        gap: 2px;
      }

      input {
        accent-color: var(--v-primary);
        block-size: 22px;
        inline-size: 22px;
      }

      .note {
        margin: 0;
      }
    `,
  ],
})
export class CoupleEventSettingsComponent {
  private readonly event = SELECTED_EVENT.event;

  protected readonly settings = [
    {
      label: 'Guests can share photos',
      detail: 'Turn off to close the guest camera and uploads.',
      on: !this.event.uploadsClosed,
    },
    {
      label: 'Guests can write wishes',
      detail: 'Wishes appear in your Guest wishes page.',
      on: true,
    },
    {
      label: 'Invitation is published',
      detail: 'Guests can open your invitation link.',
      on: this.event.status === 'published',
    },
  ];
}
