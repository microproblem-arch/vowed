import { ChangeDetectionStrategy, Component, computed, input, model } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatRm } from '../../core/models/booking.model';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { addonEntries } from './addon-entries';
import type { AddonOption } from './addon.service';
import { type AddonQuantities, quantityProblem } from './addon-validation';

/**
 * Add-ons to choose from. A service shows its options, of which a booking has one or none. Other add-ons have
 * a checkbox when one booking can have only one, otherwise a quantity.
 */
@Component({
  selector: 'app-addon-choice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    @let chosen = quantities();
    <ul>
      @for (entry of entries(); track entry.id) {
        @if (entry.group) {
          <li>
            <fieldset>
              <legend>
                <b>{{ entry.group.name }}</b>
                @if (entry.group.description) {
                  <span class="muted small">{{ entry.group.description }}</span>
                }
              </legend>
              <label class="row">
                <span class="about"><b>None</b></span>
                <input
                  type="radio"
                  [attr.name]="'service-' + entry.id"
                  [checked]="!hasChoice(entry.options)"
                  (change)="choose(entry.options, null)"
                />
              </label>
              @for (item of entry.options; track item.id) {
                <label class="row">
                  <span class="about">
                    <b>{{ item.name }}</b>
                    @if (item.description) {
                      <span class="muted small">{{ item.description }}</span>
                    }
                    <span class="small">{{ formatRm(item.unitPriceSen) }}</span>
                  </span>
                  <input
                    type="radio"
                    [attr.name]="'service-' + entry.id"
                    [checked]="!!chosen[item.id]"
                    (change)="choose(entry.options, item.id)"
                  />
                </label>
              }
            </fieldset>
          </li>
        } @else {
          @let item = entry.addon;
          @let problem = quantityProblem(item, chosen[item.id]);
          <li>
            <label class="row">
              <span class="about">
                <b>{{ item.name }}</b>
                @if (item.description) {
                  <span class="muted small">{{ item.description }}</span>
                }
                <span class="small">
                  {{ formatRm(item.unitPriceSen) }}
                  @if (item.maxQuantity > 1) {
                    each · up to {{ item.maxQuantity.toLocaleString() }}
                  }
                </span>
                @if (problem) {
                  <span class="problem">{{ problem }}</span>
                }
              </span>
              @if (item.maxQuantity === 1) {
                <input
                  type="checkbox"
                  [checked]="!!chosen[item.id]"
                  (change)="change(item.id, chosen[item.id] ? 0 : 1)"
                />
              } @else {
                <input
                  class="vw-input quantity"
                  type="number"
                  min="0"
                  [max]="item.maxQuantity"
                  placeholder="0"
                  [name]="'quantity-' + item.id"
                  [attr.name]="'quantity-' + item.id"
                  [attr.aria-label]="'Quantity of ' + item.name"
                  [attr.aria-invalid]="problem ? true : null"
                  [ngModel]="chosen[item.id]"
                  (ngModelChange)="change(item.id, $event)"
                />
              }
            </label>
          </li>
        }
      } @empty {
        <li class="muted">No add-ons are on sale right now.</li>
      }
    </ul>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      ul {
        display: grid;
        gap: 10px;
        list-style: none;
        margin: 0;
        padding: 0;
      }

      fieldset {
        border: 0;
        display: grid;
        gap: 6px;
        margin: 0;
        min-width: 0;
        padding: 0;
      }

      legend {
        display: grid;
        font-size: 14px;
        gap: 4px;
        margin-bottom: 8px;
        overflow-wrap: anywhere;
        padding: 0;
      }

      label.row {
        background: var(--v-surface);
        border: 1px solid rgb(48 59 45 / 0.16);
        border-radius: 14px;
        cursor: pointer;
        flex-wrap: nowrap;
        padding: 14px 16px;
      }

      .about {
        display: grid;
        font-size: 14px;
        gap: 4px;
        overflow-wrap: anywhere;
      }

      .quantity {
        flex: 0 0 96px;
        width: 96px;
      }

      input[type='checkbox'],
      input[type='radio'] {
        accent-color: var(--v-primary);
        flex-shrink: 0;
        height: 22px;
        width: 22px;
      }
    `,
  ],
})
export class AddonChoiceComponent {
  readonly addons = input.required<readonly AddonOption[]>();
  readonly quantities = model.required<AddonQuantities>();
  protected readonly formatRm = formatRm;
  protected readonly quantityProblem = quantityProblem;

  protected readonly entries = computed(() => addonEntries(this.addons()));

  protected hasChoice(options: readonly AddonOption[]): boolean {
    return options.some((item) => this.quantities()[item.id]);
  }

  /** Chooses one option, or none, and clears the others of the same service. */
  protected choose(options: readonly AddonOption[], chosenId: string | null): void {
    for (const { id } of options) {
      if (id === chosenId) {
        this.change(id, 1);
      } else if (this.quantities()[id]) {
        this.change(id, 0);
      }
    }
  }

  protected change(id: string, quantity: number | null): void {
    this.quantities.update((quantities) => ({ ...quantities, [id]: quantity }));
  }
}
