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
import { AddonService, type Addon, type AddonErrorKind, type AddonGroup } from './addon.service';

const NEW_ADDON: AddonDraft = {
  name: '',
  description: '',
  priceRm: null,
  maxQuantity: 1,
  status: 'inactive',
  groupId: null,
  displayOrder: 0,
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
          Service
          <select
            class="vw-input"
            name="groupId"
            [ngModel]="values.groupId"
            (ngModelChange)="chooseGroup($event)"
          >
            <option [ngValue]="null">None, sold on its own</option>
            @for (group of groups(); track group.id) {
              <option [ngValue]="group.id">{{ group.name }}</option>
            }
          </select>
          <span class="vw-hint">
            Customers choose one option of a service, such as 200 servings of an ice cream booth.
          </span>
        </label>
        <label class="vw-field">
          {{ values.groupId ? 'Name of this option' : 'Name' }}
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
          @if (!values.groupId) {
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
          }
          <label class="vw-field">
            Order in the list
            <input
              class="vw-input"
              type="number"
              min="0"
              name="displayOrder"
              [attr.aria-invalid]="issues.displayOrder ? true : null"
              [ngModel]="values.displayOrder"
              (ngModelChange)="change({ displayOrder: $event })"
            />
            @if (issues.displayOrder) {
              <span class="problem">{{ issues.displayOrder }}</span>
            }
            <span class="vw-hint">Lower numbers come first.</span>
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
  protected readonly state = signal<EditState>({ status: 'loading' });
  /** The services that this add-on can be an option of. */
  protected readonly groups = signal<AddonGroup[]>([]);
  protected readonly draft = signal<AddonDraft>(NEW_ADDON);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<AddonErrorKind | null>(null);
  protected readonly shownProblems = computed<AddonProblems>(() =>
    this.submitted() ? addonProblems(this.draft()) : {},
  );
  protected readonly errorMessages = ADDON_ERROR_MESSAGES;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const [groups, addon] = await Promise.all([
      this.addons.listGroups(),
      this.addonId ? this.addons.getAddon(this.addonId) : null,
    ]);
    const failure = [addon, groups].find((result) => result && !result.ok);
    if (failure && !failure.ok) {
      this.state.set({ status: 'error', error: failure.error });
      return;
    }
    this.groups.set(groups.ok ? groups.value : []);
    if (addon?.ok) {
      this.draft.set(toDraft(addon.value));
    }
    this.state.set({ status: 'ready' });
  }

  /** An option always has a maximum of 1. */
  protected chooseGroup(groupId: string | null): void {
    this.change(groupId ? { groupId, maxQuantity: 1 } : { groupId });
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

function toDraft({ unitPriceSen, group, ...addon }: Addon): AddonDraft {
  return {
    name: addon.name,
    description: addon.description,
    priceRm: unitPriceSen / 100,
    maxQuantity: addon.maxQuantity,
    status: addon.status,
    groupId: group?.id ?? null,
    displayOrder: addon.displayOrder,
  };
}
