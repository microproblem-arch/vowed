import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { GuestSessionService } from '../guest-session.service';
import { injectGuestText } from '../guest-text';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

@Component({
  selector: 'app-guest-thanks',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="spacer"></div>
    <div class="center stack">
      <div class="vw-eyebrow">{{ text().thanks.eyebrow }}</div>
      <h1 class="heading">
        {{ text().thanks.title }}<br /><span class="vw-serif couple">{{
          session.coupleNames()
        }}</span>
      </h1>
      <div class="vw-pane summary">
        <span
          ><b>{{ session.photosShared() }}</b>
          {{ text().thanks.photos(session.photosShared()) }}</span
        >
        <span
          ><b>{{ session.wishesSent() }}</b> {{ text().thanks.wishes(session.wishesSent()) }}</span
        >
      </div>
      <span class="vw-hint">{{ text().thanks.sharedToday }}</span>
    </div>
    <div class="spacer"></div>
    <a [routerLink]="session.photoPath()" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">
      {{ text().thanks.captureMore }}
    </a>
    <a [routerLink]="session.path('home')" class="center text-link">{{ text().common.backHome }}</a>
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .stack {
        align-items: center;
        display: flex;
        flex-direction: column;
        gap: 14px;
      }

      .heading {
        font-size: 30px;
      }

      .couple {
        font-size: 36px;
        font-style: italic;
      }

      .summary {
        display: flex;
        font-size: 15px;
        gap: 28px;
        padding: 14px 22px;
      }
    `,
  ],
})
export class GuestThanksComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
}
