import { ChangeDetectionStrategy, Component, input, model } from '@angular/core';
import { formatRm } from '../../core/models/booking.model';
import { StatusChipComponent } from '../../shared/ui/status-chip.component';
import type { PackageOption } from '../packages/package.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

/** Packages to choose from, with their current price. */
@Component({
  selector: 'app-package-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [StatusChipComponent],
  template: `
    <div class="options" role="radiogroup" aria-label="Package">
      @for (item of packages(); track item.id) {
        <label class="option" [class.chosen]="chosenId() === item.id">
          <span class="row">
            <span class="vw-serif package-name">{{ item.name }}</span>
            <input
              type="radio"
              name="package"
              [value]="item.id"
              [checked]="chosenId() === item.id"
              (change)="chosenId.set(item.id)"
            />
          </span>
          <b>{{ formatRm(item.promoPriceSen ?? item.priceSen) }}</b>
          @if (item.promoPriceSen !== undefined) {
            <span class="small">Promotion. Normally {{ formatRm(item.priceSen) }}.</span>
          }
          <span class="muted small">
            @if (item.recommendedFor) {
              {{ item.recommendedFor }} ·
            }
            uploads for {{ item.uploadDays }} days · kept for {{ item.retentionDays }} days
          </span>
          @if (item.status === 'hidden') {
            <app-status-chip class="start" kind="hidden" />
          }
        </label>
      } @empty {
        @if (!noneLabel()) {
          <p class="muted">No package can be sold right now. Activate one on the Packages page.</p>
        }
      }
      @if (noneLabel(); as label) {
        <label class="option" [class.chosen]="chosenId() === null">
          <span class="row">
            <span class="vw-serif package-name">{{ label }}</span>
            <input
              type="radio"
              name="package"
              [checked]="chosenId() === null"
              (change)="chosenId.set(null)"
            />
          </span>
          <span class="muted small">Dua Dara suggests a package and its price before you pay.</span>
        </label>
      }
    </div>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .options {
        display: flex;
        flex-wrap: wrap;
        gap: 12px;
      }

      .option {
        background: var(--v-surface);
        border: 1px solid rgb(48 59 45 / 0.16);
        border-radius: 14px;
        cursor: pointer;
        display: flex;
        flex: 1 1 200px;
        flex-direction: column;
        gap: 6px;
        padding: 16px;
      }

      .option.chosen {
        border: 2px solid var(--v-primary);
        padding: 15px;
      }

      .option input {
        accent-color: var(--v-primary);
        height: 18px;
        width: 18px;
      }

      .package-name {
        font-size: 22px;
        font-weight: 600;
      }
    `,
  ],
})
export class PackageChoiceComponent {
  readonly packages = input.required<readonly PackageOption[]>();
  readonly chosenId = model.required<string | null>();
  /** Adds the choice of no package, for customers who want advice. */
  readonly noneLabel = input<string>();
  protected readonly formatRm = formatRm;
}
