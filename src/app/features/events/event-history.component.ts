import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { actionLabel, fieldLabel, fieldValue } from './event-feedback';
import type { HistoryEntry } from './event.service';

/** Who changed the event or its booking, when and why. */
@Component({
  selector: 'app-event-history',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe],
  template: `
    <section class="vw-card box">
      <h2>History</h2>
      <ol>
        @for (entry of entries(); track entry.id) {
          <li>
            <div class="row">
              <b>{{ actionLabel(entry.action) }}</b>
              <span class="muted small">
                {{ entry.actorName }} · {{ entry.createdAt | date: 'd MMM y, h:mm a' }}
              </span>
            </div>
            @if (entry.reason) {
              <div class="small">Reason: {{ entry.reason }}</div>
            }
            @for (change of entry.changes; track change.field) {
              <div class="muted small">
                {{ fieldLabel(change.field) }}: {{ fieldValue(change.field, change.before) }} →
                {{ fieldValue(change.field, change.after) }}
              </div>
            }
          </li>
        } @empty {
          <li class="muted">Nothing recorded yet.</li>
        }
      </ol>
    </section>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      ol {
        list-style: none;
        margin: 0;
        padding: 0;
      }

      li {
        border-bottom: 1px solid rgb(48 59 45 / 0.08);
        display: grid;
        font-size: 14px;
        gap: 4px;
        overflow-wrap: anywhere;
        padding: 10px 0;
      }
    `,
  ],
})
export class EventHistoryComponent {
  readonly entries = input.required<readonly HistoryEntry[]>();
  protected readonly actionLabel = actionLabel;
  protected readonly fieldLabel = fieldLabel;
  protected readonly fieldValue = fieldValue;
}
