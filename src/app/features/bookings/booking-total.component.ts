import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { formatRm } from '../../core/models/booking.model';
import type { AddonLine } from '../addons/addon-validation';

/** What a booking costs: the package, each add-on and the total. */
@Component({
  selector: 'app-booking-total',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <dl>
      <div>
        <dt>
          {{ packageName() }}
          @if (includes()) {
            <span class="vw-hint">{{ includes() }}</span>
          }
        </dt>
        <dd>{{ formatRm(priceSen()) }}</dd>
      </div>
      @for (line of addons(); track line.addonId) {
        <div>
          <dt>
            {{ line.name }}
            @if (line.quantity > 1) {
              <span class="vw-hint">
                {{ line.quantity.toLocaleString() }} × {{ formatRm(line.unitPriceSen) }}
              </span>
            }
          </dt>
          <dd>{{ formatRm(line.totalSen) }}</dd>
        </div>
      }
      <div class="total">
        <dt>Total</dt>
        <dd>{{ formatRm(totalSen()) }}</dd>
      </div>
    </dl>
  `,
  styles: `
    dl {
      font-size: 14px;
      margin: 0;
    }

    dl div {
      border-bottom: 1px solid rgb(48 59 45 / 0.08);
      display: flex;
      gap: 12px;
      justify-content: space-between;
      padding: 9px 0;
    }

    dt {
      overflow-wrap: anywhere;
    }

    dd {
      font-weight: 600;
      margin: 0;
      white-space: nowrap;
    }

    dl .total {
      border-bottom: 0;
      font-size: 17px;
      font-weight: 600;
    }
  `,
})
export class BookingTotalComponent {
  readonly packageName = input.required<string>();
  /** What comes with the package, such as printed invitations. */
  readonly includes = input('');
  readonly priceSen = input.required<number>();
  readonly addons = input.required<readonly AddonLine[]>();
  readonly totalSen = input.required<number>();
  protected readonly formatRm = formatRm;
}
