import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { RouterLink } from '@angular/router';
import { SAMPLE_PACKAGES } from '../../core/data/sample-bookings';
import { ServicePackage, formatRm } from '../../core/models/booking.model';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

interface PackageFit {
  text: string;
  tone: 'ok' | 'warn' | 'muted';
}

/**
 * Records a new, separate event booking: the customer's requirements, a recommended package and
 * a manually verified payment. Vowed takes no payments.
 */
@Component({
  selector: 'app-new-booking',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Customers / [Customer name] / New booking</div>
        <h1>New event booking</h1>
      </div>
      <a routerLink=".." class="vw-btn vw-btn--line">Back to bookings</a>
    </div>
    <div class="vw-card customer row">
      <div>
        <b>[Customer name]</b>
        <div class="vw-hint">
          [email] · returning customer · 2 existing bookings · <app-sample-badge />
        </div>
      </div>
      <span class="muted">This creates a <b>new, separate event booking</b></span>
    </div>
    <div class="cols">
      <section class="vw-card box requirements">
        <div class="row">
          <h2>1 · Customer requirements</h2>
          <span class="vw-hint">Sent [date]</span>
        </div>
        <dl>
          @for (item of requirements; track item.label) {
            <div>
              <dt>{{ item.label }}</dt>
              <dd>{{ item.value }}</dd>
            </div>
          }
        </dl>
      </section>
      <section class="vw-card box recommendation">
        <div class="row">
          <h2>2 · Recommend a package</h2>
          <app-sample-badge label="Sample packages, prices and limits · not final" />
        </div>
        <div class="options" role="radiogroup" aria-label="Package">
          @for (item of options; track item.id) {
            <label class="option" [class.chosen]="chosen() === item.id">
              <span class="row">
                <span class="vw-serif package-name">{{ item.name }}</span>
                <input
                  type="radio"
                  name="package"
                  [checked]="chosen() === item.id"
                  (change)="chosen.set(item.id)"
                />
              </span>
              <span class="muted small">
                Up to {{ item.guestCapacity.toLocaleString() }} guests ·
                {{ item.photosPerGuest }} photos each · {{ formatRm(item.priceSen) }}
              </span>
              <span class="fit" [attr.data-tone]="fit(item).tone">{{ fit(item).text }}</span>
            </label>
          }
        </div>
        <span class="vw-hint">
          Share the recommendation with the customer before confirming. Nothing is booked until
          payment is verified.
        </span>
      </section>
    </div>
    <div class="cols">
      <form class="vw-card box half">
        <h2>3 · Confirm the booking</h2>
        <div class="two">
          <label class="vw-field">
            Payment reference
            <input
              class="vw-input"
              name="paymentReference"
              placeholder="e.g. bank transfer ref."
              [(ngModel)]="paymentReference"
            />
          </label>
          <label class="vw-field">
            Booking date
            <input class="vw-input" type="date" name="bookingDate" />
          </label>
        </div>
        <label class="confirm">
          <input type="checkbox" name="verified" [(ngModel)]="verified" />
          Payment verified manually by Dua Dara
        </label>
        <span class="vw-hint"
          >Vowed doesn’t take payments. This only records what the customer bought.</span
        >
      </form>
      <section class="vw-card box half">
        <h2>4 · This event gets</h2>
        <div class="tiles">
          <div class="vw-tile">
            <div class="vw-hint">Guest capacity</div>
            <div class="value vw-serif">{{ selected().guestCapacity }}</div>
            <div class="vw-hint">guests can join</div>
          </div>
          <div class="vw-tile">
            <div class="vw-hint">Photos per guest</div>
            <div class="value vw-serif">{{ selected().photosPerGuest }}</div>
            <div class="vw-hint">fixed by package</div>
          </div>
          <div class="vw-tile">
            <div class="vw-hint">Album retention</div>
            <div class="value vw-serif">{{ selected().retentionMonths }} months</div>
            <div class="vw-hint">after the wedding</div>
          </div>
          <div class="internal">
            <div class="row">
              <span class="vw-hint">Internal allocation</span>
              <span class="admin-only">Admin only</span>
            </div>
            <div class="value vw-serif">{{ selected().internalStorageGb }} GB</div>
            <div class="vw-hint">editable until published</div>
          </div>
        </div>
        <!-- Disabled until booking creation exists on the backend. It will then also need a
             payment reference and the "verified manually" tick. -->
        <button type="button" class="vw-btn vw-btn--primary vw-btn--lg" disabled>
          Confirm booking · assign {{ selected().name }}
        </button>
        <span class="vw-hint center">Capacity locks when the couple publishes this event.</span>
      </section>
    </div>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .customer {
        padding: 18px 22px;
      }

      .requirements {
        flex: 1 1 340px;
      }

      .recommendation {
        flex: 2 1 560px;
      }

      .half {
        flex: 1 1 420px;
      }

      dl {
        margin: 0;
      }

      dl div {
        border-bottom: 1px solid rgb(48 59 45 / 0.08);
        display: flex;
        font-size: 14px;
        gap: 12px;
        justify-content: space-between;
        padding: 9px 0;
      }

      dt {
        color: var(--v-text-muted);
      }

      dd {
        font-weight: 600;
        margin: 0;
        text-align: right;
      }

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
        flex: 1 1 220px;
        flex-direction: column;
        gap: 6px;
        padding: 16px;
      }

      .option.chosen {
        border: 2px solid var(--v-primary);
      }

      .option input,
      .confirm input {
        accent-color: var(--v-primary);
        height: 18px;
        width: 18px;
      }

      .package-name {
        font-size: 22px;
        font-weight: 600;
      }

      .fit {
        font-size: 13px;
        font-weight: 600;
      }

      .fit[data-tone='ok'] {
        color: var(--v-primary);
      }

      .fit[data-tone='warn'] {
        color: var(--v-warning);
      }

      .fit[data-tone='muted'] {
        color: var(--v-text-subtle);
      }

      .confirm {
        align-items: center;
        display: flex;
        font-size: 14px;
        gap: 10px;
      }

      .tiles {
        display: grid;
        gap: 10px;
        grid-template-columns: 1fr 1fr;
      }

      .internal {
        background: var(--v-surface);
        border: 1px dashed var(--v-border-strong);
        border-radius: 12px;
        padding: 14px;
      }

      .center {
        text-align: center;
      }
    `,
  ],
})
export class NewBookingComponent {
  // SAMPLE: read from the customer's booking request.
  private readonly expectedAttendance = 480;
  protected readonly requirements = [
    { label: 'Event', value: 'Sanding' },
    { label: 'Date', value: '[Wedding date]' },
    { label: 'Venue', value: '[Venue]' },
    { label: 'Expected attendance', value: `${this.expectedAttendance} guests` },
    { label: 'Features wanted', value: 'Invitation, guest camera, wishes' },
  ];
  protected readonly options = SAMPLE_PACKAGES.filter((item) => item.status === 'active');
  private readonly recommendedId = this.recommend();
  protected readonly chosen = signal(this.recommendedId);
  protected readonly selected = computed(
    () => this.options.find((item) => item.id === this.chosen()) ?? this.options[0],
  );
  protected readonly formatRm = formatRm;
  protected paymentReference = '';
  protected verified = false;

  protected fit(item: ServicePackage): PackageFit {
    if (item.guestCapacity < this.expectedAttendance) {
      return { text: `Too small for ${this.expectedAttendance} guests`, tone: 'warn' };
    }
    if (item.id === this.recommendedId) {
      return { text: `✓ Recommended · fits ${this.expectedAttendance} guests`, tone: 'ok' };
    }
    return { text: 'More than this event needs', tone: 'muted' };
  }

  /** The smallest active package whose capacity fits the expected attendance. */
  private recommend(): string {
    const fitting = this.options
      .filter((item) => item.guestCapacity >= this.expectedAttendance)
      .sort((a, b) => a.guestCapacity - b.guestCapacity);
    return (fitting[0] ?? this.options.at(-1))?.id ?? '';
  }
}
