import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  input,
  output,
  resource,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { todayInMalaysia } from '../../core/business-date';
import { type PaymentDraft, paymentProblems, toPayment } from '../bookings/booking-validation';
import { PackageChoiceComponent } from '../bookings/package-choice.component';
import { PackageService } from '../packages/package.service';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { EventService, type AdminEvent } from './event.service';
import { EventFormComponent, type EventChange } from './event-form.component';

/** Records a paid upgrade that Dua Dara checked. */
@Component({
  selector: 'app-event-upgrade-form',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [EventFormComponent, FormsModule, PackageChoiceComponent],
  template: `
    @let values = draft();
    @let issues = shownProblems();
    <app-event-form
      title="Record a paid upgrade"
      submitLabel="Confirm payment and upgrade"
      [saving]="saving()"
      (submitted)="submit()"
      (closed)="closed.emit()"
    >
      <span class="muted small">
        The event keeps the better of what it has and the new package. Nothing is reduced.
      </span>
      @if (packages.value(); as choices) {
        <app-package-choice [packages]="choices" [(chosenId)]="packageId" />
      } @else if (packages.isLoading()) {
        <p class="muted" role="status">Loading packages…</p>
      } @else {
        <p class="problem">Packages could not be loaded. Go back and try again.</p>
      }
      @if (submitted() && !packageId()) {
        <span class="problem">Choose the new package.</span>
      }
      <div class="two">
        <label class="vw-field">
          Amount received (RM)
          <input
            class="vw-input"
            type="number"
            min="0"
            step="0.01"
            name="amount"
            [attr.aria-invalid]="issues.amountRm ? true : null"
            [ngModel]="values.amountRm"
            (ngModelChange)="change({ amountRm: $event })"
          />
          @if (issues.amountRm) {
            <span class="problem">{{ issues.amountRm }}</span>
          }
          <span class="vw-hint">Only what was paid for the upgrade.</span>
        </label>
        <label class="vw-field">
          Payment reference
          <input
            class="vw-input"
            name="reference"
            autocomplete="off"
            [attr.aria-invalid]="issues.reference ? true : null"
            [ngModel]="values.reference"
            (ngModelChange)="change({ reference: $event })"
          />
          @if (issues.reference) {
            <span class="problem">{{ issues.reference }}</span>
          }
        </label>
        <label class="vw-field">
          Payment date
          <input
            class="vw-input"
            type="date"
            name="paidOn"
            [max]="today"
            [attr.aria-invalid]="issues.paidOn ? true : null"
            [ngModel]="values.paidOn"
            (ngModelChange)="change({ paidOn: $event })"
          />
          @if (issues.paidOn) {
            <span class="problem">{{ issues.paidOn }}</span>
          }
        </label>
      </div>
      <label class="check">
        <input
          type="checkbox"
          name="verified"
          [ngModel]="values.verified"
          (ngModelChange)="change({ verified: $event })"
        />
        Payment verified manually by Dua Dara
      </label>
      @if (issues.verified) {
        <span class="problem">{{ issues.verified }}</span>
      }
    </app-event-form>
  `,
  styles: [ADMIN_PAGE_STYLES],
})
export class EventUpgradeFormComponent {
  private readonly events = inject(EventService);
  private readonly packageService = inject(PackageService);

  readonly event = input.required<AdminEvent>();
  readonly saving = input.required<boolean>();
  readonly changed = output<EventChange>();
  readonly closed = output<void>();

  protected readonly today = todayInMalaysia();
  protected readonly submitted = signal(false);
  protected readonly packageId = signal<string | null>(null);
  protected readonly draft = signal<PaymentDraft>({
    amountRm: null,
    reference: '',
    paidOn: this.today,
    replacedEventId: null,
    verified: false,
  });
  /** Null when loading failed. */
  protected readonly packages = resource({
    loader: async () => {
      const result = await this.packageService.listPackages();
      return result.ok ? result.value.filter((item) => item.status !== 'inactive') : null;
    },
  });
  protected readonly shownProblems = computed(() => {
    if (!this.submitted()) {
      return {};
    }
    const problems = paymentProblems(this.draft(), this.today);
    // An extension is the way to give something for free.
    return this.draft().amountRm === 0
      ? { ...problems, amountRm: 'Enter the amount received. Use Extend for a free change.' }
      : problems;
  });

  protected change(changes: Partial<PaymentDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  protected submit(): void {
    this.submitted.set(true);
    const packageId = this.packageId();
    if (packageId && Object.keys(this.shownProblems()).length === 0) {
      this.changed.emit({
        notice: 'Payment recorded and event upgraded.',
        save: () => this.events.upgrade(this.event().id, packageId, toPayment(this.draft())),
      });
    }
  }
}
