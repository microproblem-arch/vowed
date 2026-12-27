import { ChangeDetectionStrategy, Component, computed, input, output, signal } from '@angular/core';
import { todayInMalaysia } from '../../core/business-date';
import { AddonChoiceComponent } from '../addons/addon-choice.component';
import type { AddonOption } from '../addons/addon.service';
import { type AddonQuantities, quantityProblem, toAddonLines } from '../addons/addon-validation';
import { formatInclusions } from '../packages/package-feedback';
import { currentPriceSen, type PackageOption } from '../packages/package.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { BookingTotalComponent } from './booking-total.component';
import {
  type DetailsDraft,
  EMPTY_DETAILS,
  bookingDetailsProblems,
  toBookingDetails,
} from './booking-validation';
import type { NewBooking } from './booking.service';
import { PackageChoiceComponent } from './package-choice.component';
import { WeddingDetailsFieldsComponent } from './wedding-details-fields.component';

/**
 * A new booking: wedding details, package, add-ons and total. Customers and Admins use the same form. The page
 * saves it, and can put an error above the button.
 */
@Component({
  selector: 'app-booking-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    AddonChoiceComponent,
    BookingTotalComponent,
    PackageChoiceComponent,
    WeddingDetailsFieldsComponent,
  ],
  template: `
    <form novalidate (submit)="submit($event)">
      <section class="vw-card box">
        <h2>1 · Wedding details</h2>
        <app-wedding-details-fields [(draft)]="details" [problems]="detailsIssues()" />
        <span class="vw-hint">
          Each event is booked on its own. A nikah and a sanding need one booking each.
        </span>
      </section>
      <section class="vw-card box">
        <h2>2 · Package</h2>
        <app-package-choice [packages]="packages()" [(chosenId)]="packageId" />
        @if (submitted() && !chosenPackage()) {
          <span class="problem">Choose a package.</span>
        }
      </section>
      <section class="vw-card box">
        <h2>3 · Add-ons</h2>
        <span class="muted small">
          Optional. Dua Dara checks that they are available on the wedding date.
        </span>
        <app-addon-choice [addons]="addons()" [(quantities)]="quantities" />
      </section>
      <section class="vw-card box">
        <h2>4 · Total</h2>
        @if (chosenPackage(); as chosen) {
          <app-booking-total
            [packageName]="chosen.name + ' package'"
            [includes]="formatInclusions(chosen)"
            [priceSen]="currentPriceSen(chosen)"
            [addons]="lines()"
            [totalSen]="totalSen()"
          />
          @if (chosen.printedInvitations > 0) {
            <span class="vw-hint">
              Printing and delivery are arranged with Dua Dara on WhatsApp.
            </span>
          }
          <span class="vw-hint">
            The booking keeps these prices and what the package includes, even if they change later.
          </span>
        } @else {
          <span class="muted small">Choose a package to see the total.</span>
        }
      </section>
      <ng-content />
      <button type="submit" class="vw-btn vw-btn--primary start" [disabled]="saving()">
        {{ saving() ? savingLabel() : submitLabel() }}
      </button>
    </form>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      form {
        display: flex;
        flex-direction: column;
        gap: 16px;
      }
    `,
  ],
})
export class BookingFormComponent {
  /** New prices may arrive while the form is open. What was typed and chosen stays. */
  readonly packages = input.required<readonly PackageOption[]>();
  readonly addons = input.required<readonly AddonOption[]>();
  readonly saving = input.required<boolean>();
  readonly submitLabel = input.required<string>();
  readonly savingLabel = input.required<string>();
  readonly completed = output<NewBooking>();

  protected readonly submitted = signal(false);
  protected readonly details = signal<DetailsDraft>(EMPTY_DETAILS);
  protected readonly packageId = signal<string | null>(null);
  protected readonly quantities = signal<AddonQuantities>({});

  protected readonly detailsIssues = computed(() =>
    this.submitted() ? bookingDetailsProblems(this.details(), todayInMalaysia()) : {},
  );
  protected readonly chosenPackage = computed(() =>
    this.packages().find((item) => item.id === this.packageId()),
  );
  protected readonly lines = computed(() => toAddonLines(this.addons(), this.quantities()));
  protected readonly totalSen = computed(() => {
    const chosen = this.chosenPackage();
    return this.lines().reduce(
      (total, line) => total + line.totalSen,
      chosen ? currentPriceSen(chosen) : 0,
    );
  });
  protected readonly currentPriceSen = currentPriceSen;
  protected readonly formatInclusions = formatInclusions;

  protected submit(event: Event): void {
    event.preventDefault();
    this.submitted.set(true);
    const chosen = this.chosenPackage();
    const hasQuantityProblem = this.addons().some((item) =>
      quantityProblem(item, this.quantities()[item.id]),
    );
    if (
      this.saving() ||
      !chosen ||
      hasQuantityProblem ||
      Object.keys(this.detailsIssues()).length > 0
    ) {
      return;
    }
    this.completed.emit({
      ...toBookingDetails(this.details()),
      packageId: chosen.id,
      addons: this.lines(),
      totalSen: this.totalSen(),
    });
  }
}
