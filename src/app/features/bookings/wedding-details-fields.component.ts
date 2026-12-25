import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import type { DetailsDraft, Problems } from './booking-validation';

/** The wedding details of a booking or a paid event. */
@Component({
  selector: 'app-wedding-details-fields',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    @let values = draft();
    @let issues = problems();
    <div class="two">
      <label class="vw-field">
        Event name
        <input
          class="vw-input"
          name="eventName"
          autocomplete="off"
          placeholder="e.g. Sanding"
          [attr.aria-invalid]="issues.eventName ? true : null"
          [ngModel]="values.eventName"
          (ngModelChange)="change({ eventName: $event })"
        />
        @if (issues.eventName) {
          <span class="problem">{{ issues.eventName }}</span>
        }
      </label>
      @if (!isPaid()) {
        <label class="vw-field">
          Wedding date
          <input
            class="vw-input"
            type="date"
            name="eventDate"
            [attr.aria-invalid]="issues.eventDate ? true : null"
            [ngModel]="values.eventDate"
            (ngModelChange)="change({ eventDate: $event })"
          />
          @if (issues.eventDate) {
            <span class="problem">{{ issues.eventDate }}</span>
          }
        </label>
      }
    </div>
    <div class="two">
      <label class="vw-field">
        Venue
        <input
          class="vw-input"
          name="venueName"
          autocomplete="off"
          [attr.aria-invalid]="issues.venueName ? true : null"
          [ngModel]="values.venueName"
          (ngModelChange)="change({ venueName: $event })"
        />
        @if (issues.venueName) {
          <span class="problem">{{ issues.venueName }}</span>
        }
      </label>
      <label class="vw-field">
        Expected attendance
        <input
          class="vw-input"
          type="number"
          min="1"
          name="expectedAttendance"
          [attr.aria-invalid]="issues.expectedAttendance ? true : null"
          [ngModel]="values.expectedAttendance"
          (ngModelChange)="change({ expectedAttendance: $event })"
        />
        @if (issues.expectedAttendance) {
          <span class="problem">{{ issues.expectedAttendance }}</span>
        }
        <span class="vw-hint">For guidance only. The number of guests is never limited.</span>
      </label>
    </div>
    @if (!isPaid()) {
      <label class="vw-field">
        WhatsApp number
        <input
          class="vw-input"
          type="tel"
          name="contactPhone"
          autocomplete="tel"
          placeholder="e.g. 012-345 6789"
          [attr.aria-invalid]="issues.contactPhone ? true : null"
          [ngModel]="values.contactPhone"
          (ngModelChange)="change({ contactPhone: $event })"
        />
        @if (issues.contactPhone) {
          <span class="problem">{{ issues.contactPhone }}</span>
        }
        <span class="vw-hint">
          For messages about this booking and its payment. Add the country code for a number outside
          Malaysia.
        </span>
      </label>
    }
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      :host {
        gap: 14px;
      }
    `,
  ],
})
export class WeddingDetailsFieldsComponent {
  readonly draft = model.required<DetailsDraft>();
  readonly problems = input<Problems<DetailsDraft>>({});
  /** Hides what does not belong to this form after payment: the phone, and the date with its own form. */
  readonly isPaid = input(false);

  protected change(changes: Partial<DetailsDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }
}
