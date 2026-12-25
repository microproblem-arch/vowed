import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { RouterLink } from '@angular/router';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BOOKING_ERROR_MESSAGES } from './booking-feedback';
import type { BookingErrorKind } from './booking.service';

/** Explains a failed booking request, with the way out that fits it. */
@Component({
  selector: 'app-booking-error',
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
export class BookingErrorComponent {
  readonly title = input.required<string>();
  readonly error = input.required<BookingErrorKind>();
  readonly reload = output<void>();
  protected readonly messages = BOOKING_ERROR_MESSAGES;

  protected canReload(): boolean {
    return [
      'unavailable',
      'not-open',
      'request-changed',
      'not-approved',
      'price-changed',
      'addon-unavailable',
      'quantity-exceeded',
      'amount-mismatch',
      'replacement-required',
      'not-replaceable',
    ].includes(this.error());
  }
}
