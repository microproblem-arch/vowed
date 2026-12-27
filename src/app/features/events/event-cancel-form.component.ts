import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  signal,
} from '@angular/core';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { EventService, type AdminEvent } from './event.service';
import { EventFormComponent, type EventChange } from './event-form.component';
import { ReasonFieldComponent } from './reason-field.component';

/** Closes an event for good. */
@Component({
  selector: 'app-event-cancel-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EventFormComponent, ReasonFieldComponent],
  template: `
    <app-event-form
      title="Cancel this event?"
      submitLabel="Cancel event"
      [saving]="saving()"
      (submitted)="submit()"
      (closed)="closed.emit()"
    >
      <span class="problem">
        This cannot be undone. Guests lose access at once. Cancelling does not refund the payment
        automatically, so arrange any refund with the customer outside Vowed. The payment stays on
        record and cannot pay for another booking. If the wedding only moves, go back and use Move
        date. To change the name or venue, use Correct details.
      </span>
      <app-reason-field [(reason)]="reason" [missing]="reasonMissing()" />
    </app-event-form>
  `,
  styles: [ADMIN_PAGE_STYLES],
})
export class EventCancelFormComponent {
  private readonly events = inject(EventService);
  private readonly submitted = signal(false);

  readonly event = input.required<AdminEvent>();
  readonly saving = input.required<boolean>();
  readonly changed = output<EventChange>();
  readonly closed = output<void>();

  protected readonly reason = signal('');
  protected readonly reasonMissing = computed(() => this.submitted() && !this.reason().trim());

  protected submit(): void {
    this.submitted.set(true);
    if (!this.reasonMissing()) {
      this.changed.emit({
        notice: 'Event cancelled.',
        save: () => this.events.cancel(this.event().id, this.reason().trim()),
      });
    }
  }
}
