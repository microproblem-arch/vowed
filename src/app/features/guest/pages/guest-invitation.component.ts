import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';
import { GuestSessionService } from '../guest-session.service';
import { formatEventDate, injectGuestText } from '../guest-text';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

@Component({
  selector: 'app-guest-invitation',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    @if (session.event(); as event) {
      <div class="vw-pane card center" [attr.data-wedding-theme]="event.theme">
        @if (event.decoration === 'arch') {
          <img class="arch" src="/images/vowed/venue.webp" [alt]="text().invitation.venueImage" />
        }
        <div class="vw-eyebrow">{{ event.heading || text().invitation.eyebrow }}</div>
        <h1 class="names">
          {{ event.bride }} <span class="amp">&amp;</span><br />{{ event.groom }}
        </h1>
        <p class="muted quote">“{{ event.welcomeMessage }}”</p>
        <div class="when">
          <div>
            <b>{{ dateLabel() }}</b> · {{ event.startTime }}
          </div>
          <div>{{ event.venueName }}</div>
          <div class="vw-hint">{{ event.venueAddress }}</div>
        </div>
      </div>
      @if (session.guestName(); as name) {
        <a
          [routerLink]="session.path('home')"
          class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
        >
          {{ text().invitation.continueAs(name) }}
        </a>
      } @else if (event.sharingEnded) {
        <p class="vw-pane ended center">{{ text().problems.sharingEnded }}</p>
      } @else {
        <a
          [routerLink]="session.path('name')"
          class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
        >
          {{ text().invitation.join }}
        </a>
      }
      <p class="vw-hint center">{{ text().invitation.noApp }}</p>
      <p class="vw-hint center">
        {{ text().invitation.poweredBy }} <span class="vw-serif brand">Vowed</span>
      </p>
    }
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .card {
        align-items: center;
        display: flex;
        flex-direction: column;
        gap: 12px;
        padding: 18px 18px 24px;
      }

      .arch {
        aspect-ratio: 3 / 4;
        border: 6px solid var(--w-bg);
        border-radius: 999px 999px 18px 18px;
        max-width: 260px;
        object-fit: cover;
        width: 100%;
      }

      .quote {
        font-family: var(--v-font-serif);
        font-size: 18px;
        font-style: italic;
      }

      .when {
        display: flex;
        flex-direction: column;
        font-size: 15px;
        gap: 4px;
      }

      .ended {
        font-size: 15px;
        padding: 16px;
      }

      .brand {
        color: var(--v-text);
        font-size: 16px;
      }
    `,
  ],
})
export class GuestInvitationComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  private readonly language = inject(LanguageService);
  protected readonly dateLabel = computed(() =>
    formatEventDate(this.session.date(), this.language.current()),
  );
}
