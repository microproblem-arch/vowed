import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon.component';
import { injectEventStatusPage } from '../guest-event-status';
import { GuestSessionService } from '../guest-session.service';
import { injectGuestText, problemText } from '../guest-text';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

/** The backend enforces the same limit. */
const MAX_WISH_LENGTH = 500;

@Component({
  selector: 'app-guest-wish',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, IconComponent, RouterLink],
  template: `
    <header class="row">
      <a
        [routerLink]="session.path('home')"
        class="vw-pane round"
        [attr.aria-label]="text().common.back"
      >
        <app-icon name="back" [size]="20" />
      </a>
      <span class="vw-eyebrow">{{ text().wish.eyebrow }}</span>
    </header>
    <h1 class="heading">
      {{ text().wish.title }}<br /><span class="vw-serif couple">{{ session.coupleNames() }}</span>
    </h1>
    @if (session.event()?.acceptsWishes) {
      <form class="vw-pane card" (ngSubmit)="send()">
        <div class="row">
          <span class="muted"
            >{{ text().wish.signedAs }} <b>{{ session.guestName() }}</b></span
          >
          <span class="spacer"></span>
          <a [routerLink]="session.path('name')" class="change">{{ text().wish.change }}</a>
        </div>
        <label class="vw-field">
          {{ text().wish.label }}
          <textarea
            class="vw-input"
            name="wish"
            rows="6"
            [(ngModel)]="wish"
            [maxlength]="maxLength"
          ></textarea>
          <span class="row vw-hint">
            <span>{{ text().wish.private }}</span><span class="spacer"></span>{{ wish.length }} /
            {{ maxLength }}
          </span>
        </label>
        @if (error()) {
          <p class="problem" role="alert">{{ error() }}</p>
        }
        <button
          class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
          [disabled]="!wish.trim() || sending()"
        >
          {{ sending() ? text().wish.sending : text().wish.send }}
        </button>
      </form>
    } @else {
      <p class="vw-pane card">
        {{
          session.event()?.sharingEnded
            ? text().problems.sharingEnded
            : text().problems.wishesClosed
        }}
      </p>
    }
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .heading {
        font-size: 30px;
      }

      .couple {
        font-style: italic;
      }

      .card {
        display: flex;
        flex-direction: column;
        gap: 14px;
        padding: 20px;
      }

      .change {
        font-size: 14px;
        font-weight: 600;
        padding: 10px 0;
      }
    `,
  ],
})
export class GuestWishComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  private readonly router = inject(Router);
  protected readonly maxLength = MAX_WISH_LENGTH;
  private readonly showEventStatus = injectEventStatusPage();
  protected wish = '';
  protected readonly sending = signal(false);
  protected readonly error = signal('');

  protected async send(): Promise<void> {
    if (!this.wish.trim() || this.sending()) {
      return;
    }
    this.sending.set(true);
    this.error.set('');
    const result = await this.session.sendWish(this.wish);
    this.sending.set(false);

    if (result.ok) {
      void this.router.navigate(this.session.path('thanks'));
    } else if (result.problem === 'session-ended') {
      // The event closed while this page was open.
      this.showEventStatus('event-unavailable');
    } else {
      const { problems } = this.text();
      this.error.set(problemText(problems, result.problem, problems.invalidWish));
    }
  }
}
