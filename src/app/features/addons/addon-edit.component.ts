import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { ADDON_ERROR_MESSAGES } from './addon-feedback';
import {
  type AddonDraft,
  type AddonProblems,
  addonProblems,
  toAddonValues,
} from './addon-validation';
import { AddonService, type AddonErrorKind } from './addon.service';

const NEW_ADDON: AddonDraft = {
  name: '',
  description: '',
  priceRm: null,
  maxQuantity: 1,
  status: 'inactive',
};

type EditState = { status: 'loading' | 'ready' } | { status: 'error'; error: AddonErrorKind };

/** Creates an add-on, or edits the one in :addonId. */
@Component({
  selector: 'app-addon-edit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink],
  template: `
    @let current = state();
    @let values = draft();
    <div class="head">
      <div>
        <div class="crumbs">Admin / Add-ons / {{ values.name || (isNew ? 'New add-on' : '') }}</div>
        <h1>{{ isNew ? 'Create add-on' : 'Edit add-on' }}</h1>
      </div>
      <a routerLink="/admin/addons" class="vw-btn vw-btn--line">All add-ons</a>
    </div>
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading add-on…</p>
    } @else if (current.status === 'error') {
      <div class="vw-card box" role="alert">
        <h2>Add-on could not be loaded</h2>
        <p class="muted">{{ errorMessages[current.error] }}</p>
        @if (current.error === 'signed-out') {
          <a class="vw-btn vw-btn--line start" routerLink="/login">Log in again</a>
        } @else if (current.error === 'unavailable') {
          <button type="button" class="vw-btn vw-btn--line start" (click)="load()">
            Try again
          </button>
        }
      </div>
    } @else {
      @let issues = shownProblems();
      <form class="vw-card box" novalidate (submit)="save($event)">
        <label class="vw-field">
          Name
          <input
            class="vw-input"
            name="name"
            autocomplete="off"
            placeholder="e.g. Printed QR code"
            [attr.aria-invalid]="issues.name ? true : null"
            [ngModel]="values.name"
            (ngModelChange)="change({ name: $event })"
          />
          @if (issues.name) {
            <span class="problem">{{ issues.name }}</span>
          }
        </label>
        <label class="vw-field">
          Description
          <textarea
            class="vw-input"
            name="description"
            rows="2"
            [attr.aria-invalid]="issues.description ? true : null"
            [ngModel]="values.description"
            (ngModelChange)="change({ description: $event })"
          ></textarea>
          @if (issues.description) {
            <span class="problem">{{ issues.description }}</span>
          }
        </label>
        <div class="two">
          <label class="vw-field">
            Price for one (RM)
            <input
              class="vw-input"
              type="number"
              min="0"
              step="0.01"
              name="price"
              [attr.aria-invalid]="issues.priceRm ? true : null"
              [ngModel]="values.priceRm"
              (ngModelChange)="change({ priceRm: $event })"
            />
            @if (issues.priceRm) {
              <span class="problem">{{ issues.priceRm }}</span>
            }
          </label>
          <label class="vw-field">
            Maximum per booking
            <input
              class="vw-input"
              type="number"
              min="1"
              name="maxQuantity"
              [attr.aria-invalid]="issues.maxQuantity ? true : null"
              [ngModel]="values.maxQuantity"
              (ngModelChange)="change({ maxQuantity: $event })"
            />
            @if (issues.maxQuantity) {
              <span class="problem">{{ issues.maxQuantity }}</span>
            }
            <span class="vw-hint">With 1, customers tick a box instead of typing a number.</span>
          </label>
        </div>
        <label class="check">
          <input
            type="checkbox"
            name="isActive"
            [checked]="values.status === 'active'"
            (change)="change({ status: values.status === 'active' ? 'inactive' : 'active' })"
          />
          On sale, so customers can add it to a booking
        </label>
        <span class="vw-hint">
          Bookings that were already made keep their name and price for this add-on.
        </span>
        @if (saveError(); as failure) {
          <div role="alert">
            <p class="problem">{{ errorMessages[failure] }}</p>
            @if (failure === 'signed-out') {
              <a routerLink="/login">Log in again</a>
            }
          </div>
        }
        <button type="submit" class="vw-btn vw-btn--primary start" [disabled]="saving()">
          {{ saving() ? 'Saving add-on…' : 'Save add-on' }}
        </button>
      </form>
    }
  `,
  styles: [ADMIN_PAGE_STYLES, 'p { margin: 0; }'],
})
export class AddonEditComponent {
  private readonly addons = inject(AddonService);
  private readonly router = inject(Router);
  /** Missing on /admin/addons/new. */
  private readonly addonId = inject(ActivatedRoute).snapshot.paramMap.get('addonId');
  private readonly submitted = signal(false);

  protected readonly isNew = this.addonId === null;
  protected readonly state = signal<EditState>({ status: this.isNew ? 'ready' : 'loading' });
  protected readonly draft = signal<AddonDraft>(NEW_ADDON);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<AddonErrorKind | null>(null);
  protected readonly shownProblems = computed<AddonProblems>(() =>
    this.submitted() ? addonProblems(this.draft()) : {},
  );
  protected readonly errorMessages = ADDON_ERROR_MESSAGES;

  constructor() {
    if (!this.isNew) {
      void this.load();
    }
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.addons.getAddon(this.addonId!);
    if (!result.ok) {
      this.state.set({ status: 'error', error: result.error });
      return;
    }
    const { name, description, unitPriceSen, maxQuantity, status } = result.value;
    this.draft.set({ name, description, priceRm: unitPriceSen / 100, maxQuantity, status });
    this.state.set({ status: 'ready' });
  }

  protected change(changes: Partial<AddonDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    this.submitted.set(true);
    this.saveError.set(null);
    if (Object.keys(this.shownProblems()).length > 0) {
      return;
    }
    const values = toAddonValues(this.draft());
    this.saving.set(true);
    try {
      const result = this.addonId
        ? await this.addons.updateAddon(this.addonId, values)
        : await this.addons.createAddon(values);
      if (result.ok) {
        await this.router.navigateByUrl('/admin/addons', {
          state: { savedAddonName: values.name },
        });
      } else {
        this.saveError.set(result.error);
      }
    } finally {
      this.saving.set(false);
    }
  }
}
