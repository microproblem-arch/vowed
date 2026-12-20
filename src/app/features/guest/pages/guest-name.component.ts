import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { injectEventStatusPage } from '../guest-event-status';
import { GuestSessionService } from '../guest-session.service';
import { injectGuestText, problemText } from '../guest-text';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

const MAX_NAME_LENGTH = 40;

@Component({
  selector: 'app-guest-name',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <div class="center vw-serif couple">{{ session.coupleNames() }}</div>
    <form class="vw-pane card" (ngSubmit)="continue()">
      <div class="vw-eyebrow">{{ text().name.welcome }}</div>
      <h1>{{ text().name.question }}</h1>
      <label class="vw-field">
        {{ text().name.label }}
        <input
          class="vw-input big"
          name="name"
          [(ngModel)]="name"
          required
          [maxlength]="maxNameLength"
          autocomplete="name"
        />
        <span class="vw-hint">{{ text().name.hint }}</span>
      </label>
      @if (error()) {
        <p class="problem" role="alert">{{ error() }}</p>
      }
      <button
        class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
        [disabled]="!name.trim() || joining()"
      >
        {{ joining() ? text().name.joining : text().name.continue }}
      </button>
    </form>
    <div class="vw-pane steps">
      <div class="vw-eyebrow">{{ text().name.howItWorks }}</div>
      @for (step of text().name.steps; track $index) {
        <div class="row">
          <span class="number">{{ $index + 1 }}</span>{{ step }}
        </div>
      }
    </div>
    <p class="vw-hint center">{{ text().name.privacy }}</p>
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .couple {
        font-size: 22px;
      }

      .card {
        display: flex;
        flex-direction: column;
        gap: 16px;
        padding: 22px;
      }

      h1 {
        font-size: 30px;
      }

      .big {
        font-size: 18px;
        height: 54px;
      }

      .steps {
        display: flex;
        flex-direction: column;
        font-size: 15px;
        gap: 12px;
        padding: 18px;
      }

      .number {
        align-items: center;
        background: var(--v-secondary);
        border-radius: 14px;
        color: var(--v-primary);
        display: flex;
        flex: none;
        font-size: 13px;
        font-weight: 600;
        height: 28px;
        justify-content: center;
        width: 28px;
      }
    `,
  ],
})
export class GuestNameComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  private readonly router = inject(Router);
  protected readonly maxNameLength = MAX_NAME_LENGTH;
  private readonly showEventStatus = injectEventStatusPage();
  protected name = this.session.guestName();
  protected readonly joining = signal(false);
  protected readonly error = signal('');

  protected async continue(): Promise<void> {
    if (!this.name.trim() || this.joining()) {
      return;
    }
    this.joining.set(true);
    this.error.set('');
    const result = await this.session.join(this.name);
    this.joining.set(false);

    if (result.ok) {
      void this.router.navigate(this.session.path('home'));
    } else if (result.problem === 'event-unavailable') {
      this.showEventStatus('event-unavailable');
    } else {
      const { problems } = this.text();
      this.error.set(problemText(problems, result.problem, problems.invalidName));
    }
  }
}
