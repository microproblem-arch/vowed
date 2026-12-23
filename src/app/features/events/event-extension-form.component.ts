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
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { deadlinesAfterExtension } from './event-deadlines';
import { EventService, type AdminEvent, type Extension } from './event.service';
import { EventFormComponent, type EventChange } from './event-form.component';
import { ReasonFieldComponent } from './reason-field.component';

/** A cleared number field is null. */
type ExtensionDraft = { [K in keyof Extension]: number | null };

/** Gives more time or storage without a payment. */
@Component({
  selector: 'app-event-extension-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, EventFormComponent, FormsModule, ReasonFieldComponent],
  template: `
    @let values = draft();
    <app-event-form
      title="Extend for free"
      submitLabel="Extend event"
      [saving]="saving()"
      (submitted)="submit()"
      (closed)="closed.emit()"
    >
      <span class="muted small">
        Gives more time or storage without a payment. Values can only go up.
      </span>
      <div class="two">
        <label class="vw-field">
          Guest uploads (days after the wedding)
          <input
            class="vw-input"
            type="number"
            name="uploadDays"
            [min]="event().uploadDays"
            [ngModel]="values.uploadDays"
            (ngModelChange)="change({ uploadDays: $event })"
          />
        </label>
        <label class="vw-field">
          Album kept (days after the wedding)
          <input
            class="vw-input"
            type="number"
            name="retentionDays"
            [min]="event().retentionDays"
            [ngModel]="values.retentionDays"
            (ngModelChange)="change({ retentionDays: $event })"
          />
        </label>
        <label class="vw-field">
          Internal storage (GB)
          <input
            class="vw-input"
            type="number"
            name="storageGb"
            [min]="event().storageGb"
            [ngModel]="values.storageGb"
            (ngModelChange)="change({ storageGb: $event })"
          />
        </label>
      </div>
      @if (submitted() && problem()) {
        <span class="problem">{{ problem() }}</span>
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
export class EventExtensionFormComponent {
  private readonly events = inject(EventService);

  readonly event = input.required<AdminEvent>();
  readonly saving = input.required<boolean>();
  readonly changed = output<EventChange>();
  readonly closed = output<void>();

  protected readonly submitted = signal(false);
  protected readonly draft = linkedSignal<ExtensionDraft>(() => {
    const { uploadDays, retentionDays, storageGb } = this.event();
    return { uploadDays, retentionDays, storageGb };
  });
  protected readonly reason = signal('');
  protected readonly reasonMissing = computed(() => this.submitted() && !this.reason().trim());

  protected readonly problem = computed(() => {
    const event = this.event();
    const { uploadDays, retentionDays, storageGb } = this.draft();
    if (![uploadDays, retentionDays, storageGb].every(Number.isInteger)) {
      return 'Use whole numbers.';
    }
    if (
      uploadDays! < event.uploadDays ||
      retentionDays! < event.retentionDays ||
      storageGb! < event.storageGb
    ) {
      return 'An event can only be extended. Use the current values or higher ones.';
    }
    if (retentionDays! <= uploadDays!) {
      return 'Keep the album longer than guests can upload.';
    }
    const isSame =
      uploadDays === event.uploadDays &&
      retentionDays === event.retentionDays &&
      storageGb === event.storageGb;
    return isSame ? 'Raise at least one value.' : '';
  });
  protected readonly deadlines = computed(() => {
    const { uploadDays, retentionDays } = this.draft();
    return this.problem()
      ? null
      : deadlinesAfterExtension(this.event(), uploadDays!, retentionDays!);
  });

  protected change(changes: Partial<ExtensionDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  protected submit(): void {
    this.submitted.set(true);
    if (!this.problem() && !this.reasonMissing()) {
      const extension = this.draft() as Extension;
      this.changed.emit({
        notice: 'Event extended.',
        save: () => this.events.extend(this.event().id, extension, this.reason().trim()),
      });
    }
  }
}
