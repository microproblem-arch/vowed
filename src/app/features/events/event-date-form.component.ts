import { DatePipe } from '@angular/common';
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
import { FormsModule } from '@angular/forms';
import { todayInMalaysia } from '../../core/business-date';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { deadlinesAfterMove } from './event-deadlines';
import { EventService, type AdminEvent } from './event.service';
import { EventFormComponent, type EventChange } from './event-form.component';
import { ReasonFieldComponent } from './reason-field.component';

/** Moves the wedding, and shows what happens to the deadlines first. */
@Component({
  selector: 'app-event-date-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, EventFormComponent, FormsModule, ReasonFieldComponent],
  template: `
    <app-event-form
      title="Move the wedding date"
      submitLabel="Move date"
      [saving]="saving()"
      (submitted)="submit()"
      (closed)="closed.emit()"
    >
      <label class="vw-field">
        New wedding date
        <input
          class="vw-input"
          type="date"
          name="eventDate"
          [min]="today"
          [attr.aria-invalid]="shownDateProblem() ? true : null"
          [(ngModel)]="date"
        />
        @if (shownDateProblem(); as problem) {
          <span class="problem">{{ problem }}</span>
        }
      </label>
      @if (wouldShorten()) {
        <label class="check">
          <input type="checkbox" name="allowShorter" [(ngModel)]="allowShorter" />
          Also move the deadlines earlier. Guests and the couple were promised the current ones.
        </label>
      }
      @if (deadlines(); as after) {
        <p class="vw-hint" role="status">
          Guest uploads will end {{ after.uploadsEndOn | date: 'd MMM y' }} and the album will be
          kept until {{ after.retentionEndsOn | date: 'd MMM y' }}.
        </p>
      }
      <app-reason-field [(reason)]="reason" [missing]="reasonMissing()" />
    </app-event-form>
  `,
  styles: [ADMIN_PAGE_STYLES],
})
export class EventDateFormComponent {
  private readonly events = inject(EventService);
  private readonly submitted = signal(false);

  readonly event = input.required<AdminEvent>();
  readonly saving = input.required<boolean>();
  readonly changed = output<EventChange>();
  readonly closed = output<void>();

  protected readonly today = todayInMalaysia();
  protected readonly date = linkedSignal(() => this.event().eventDate);
  protected readonly allowShorter = signal(false);
  protected readonly reason = signal('');

  private readonly dateProblem = computed(() => {
    if (!this.date() || this.date() < this.today) {
      return 'Choose today or a later date.';
    }
    return this.date() === this.event().eventDate ? 'Choose another date.' : '';
  });
  protected readonly shownDateProblem = computed(() =>
    this.submitted() ? this.dateProblem() : '',
  );
  protected readonly reasonMissing = computed(() => this.submitted() && !this.reason().trim());

  /** Only a published event keeps its deadlines, so only then is there a choice. */
  protected readonly wouldShorten = computed(
    () =>
      !this.dateProblem() &&
      this.event().stage === 'published' &&
      deadlinesAfterMove(this.event(), this.date(), true).retentionEndsOn <
        this.event().retentionEndsOn,
  );
  private readonly shortens = computed(() => this.wouldShorten() && this.allowShorter());
  protected readonly deadlines = computed(() =>
    this.dateProblem() ? null : deadlinesAfterMove(this.event(), this.date(), this.shortens()),
  );

  protected submit(): void {
    this.submitted.set(true);
    if (!this.dateProblem() && !this.reasonMissing()) {
      const date = this.date();
      const shortens = this.shortens();
      this.changed.emit({
        notice: 'Wedding date moved.',
        save: () => this.events.moveDate(this.event().id, date, this.reason().trim(), shortens),
      });
    }
  }
}
