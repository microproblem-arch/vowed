import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import {
  type DetailsDraft,
  EMPTY_DETAILS,
  detailsProblems,
  toDetails,
} from '../bookings/booking-validation';
import { WeddingDetailsFieldsComponent } from '../bookings/wedding-details-fields.component';
import { EventService, type AdminEvent } from './event.service';
import { EventFormComponent, type EventChange } from './event-form.component';

/** Corrects the name, venue and attendance. The date is moved separately, because deadlines depend on it. */
@Component({
  selector: 'app-event-details-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EventFormComponent, WeddingDetailsFieldsComponent],
  template: `
    <app-event-form
      title="Correct wedding details"
      submitLabel="Save details"
      [saving]="saving()"
      (submitted)="submit()"
      (closed)="closed.emit()"
    >
      <app-wedding-details-fields [(draft)]="draft" [problems]="shownProblems()" [isPaid]="true" />
      <span class="vw-hint">Guests see the venue on the invitation.</span>
    </app-event-form>
  `,
})
export class EventDetailsFormComponent {
  private readonly events = inject(EventService);
  private readonly submitted = signal(false);

  readonly event = input.required<AdminEvent>();
  readonly saving = input.required<boolean>();
  readonly changed = output<EventChange>();
  readonly closed = output<void>();

  protected readonly draft = linkedSignal<DetailsDraft>(() => {
    const { eventName, eventDate, venueName, expectedAttendance } = this.event();
    return {
      ...EMPTY_DETAILS,
      eventName,
      eventDate,
      venueName: venueName ?? '',
      expectedAttendance,
    };
  });
  protected readonly shownProblems = computed(() => {
    const { eventDate } = this.event();
    return this.submitted() ? detailsProblems(this.draft(), eventDate, eventDate) : {};
  });

  protected submit(): void {
    this.submitted.set(true);
    if (Object.keys(this.shownProblems()).length === 0) {
      this.changed.emit({
        notice: 'Wedding details corrected.',
        save: () => this.events.correctDetails(this.event().id, toDetails(this.draft())),
      });
    }
  }
}
