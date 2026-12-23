import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { EVENT_ERROR_MESSAGES } from './event-feedback';
import type { EventErrorKind } from './event.service';

/** Explains a failed event request, with the way out that fits it. */
@Component({
  selector: 'app-event-error',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="vw-card box" role="alert">
      <h2>{{ title() }}</h2>
      <p class="problem">{{ messages[error()] }}</p>
      @if (error() === 'signed-out') {
        <a class="vw-btn vw-btn--line start" routerLink="/login">Log in again</a>
      } @else if (canReload()) {
        <button type="button" class="vw-btn vw-btn--line start" (click)="reload.emit()">
          Reload
        </button>
      }
    </div>
  `,
  styles: [ADMIN_PAGE_STYLES, 'p { margin: 0; }'],
})
export class EventErrorComponent {
  readonly title = input.required<string>();
  readonly error = input.required<EventErrorKind>();
  readonly reload = output<void>();
  protected readonly messages = EVENT_ERROR_MESSAGES;

  protected canReload(): boolean {
    return ['unavailable', 'closed', 'cannot-reduce'].includes(this.error());
  }
}
