import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import type { EventResult } from './event.service';

/** A checked change. The event page saves it, shows errors and reloads. */
export interface EventChange {
  notice: string;
  save: () => Promise<EventResult<void>>;
}

/** The frame that every form on the event page shares. */
@Component({
  selector: 'app-event-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <form class="vw-card box" novalidate (submit)="$event.preventDefault(); submitted.emit()">
      <h2>{{ title() }}</h2>
      <ng-content />
      <div class="actions">
        <button type="submit" class="vw-btn vw-btn--primary" [disabled]="saving()">
          {{ saving() ? 'Saving…' : submitLabel() }}
        </button>
        <button
          type="button"
          class="vw-btn vw-btn--line"
          [disabled]="saving()"
          (click)="closed.emit()"
        >
          Back
        </button>
      </div>
    </form>
  `,
  styles: ADMIN_PAGE_STYLES,
})
export class EventFormComponent {
  readonly title = input.required<string>();
  readonly submitLabel = input.required<string>();
  readonly saving = input.required<boolean>();
  readonly submitted = output<void>();
  readonly closed = output<void>();
}
