import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

const REASON_MAX_LENGTH = 300;

/** Why an Admin makes a change. The database refuses the change without it. */
@Component({
  selector: 'app-reason-field',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <label class="vw-field">
      Reason
      <textarea
        class="vw-input"
        name="reason"
        rows="2"
        [maxlength]="maxLength"
        [attr.aria-invalid]="missing() ? true : null"
        [(ngModel)]="reason"
      ></textarea>
      @if (missing()) {
        <span class="problem">Enter a reason.</span>
      }
      <span class="vw-hint">Kept in the event's history.</span>
    </label>
  `,
  styles: ADMIN_PAGE_STYLES,
})
export class ReasonFieldComponent {
  readonly reason = model.required<string>();
  readonly missing = input(false);
  protected readonly maxLength = REASON_MAX_LENGTH;
}
