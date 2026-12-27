import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { ADDON_ERROR_MESSAGES } from './addon-feedback';
import {
  type AddonGroupDraft,
  type AddonGroupProblems,
  addonGroupProblems,
  toAddonGroupValues,
} from './addon-validation';
import { AddonService, type AddonErrorKind } from './addon.service';

const NEW_SERVICE: AddonGroupDraft = { name: '', description: '', displayOrder: 0 };

type EditState = { status: 'loading' | 'ready' } | { status: 'error'; error: AddonErrorKind };

/** Creates a service with options, or edits the one in :groupId. Its options are add-ons. */
@Component({
  selector: 'app-addon-group-edit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink],
  template: `
    @let current = state();
    @let values = draft();
    <div class="head">
      <div>
        <div class="crumbs">
          Admin / Add-ons / {{ values.name || (isNew ? 'New service' : '') }}
        </div>
        <h1>{{ isNew ? 'Create service' : 'Edit service' }}</h1>
      </div>
      <a routerLink="/admin/addons" class="vw-btn vw-btn--line">All add-ons</a>
    </div>
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading service…</p>
    } @else if (current.status === 'error') {
      <div class="vw-card box" role="alert">
        <h2>Service could not be loaded</h2>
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
        <span class="muted small">
          Customers choose one option of a service, or none. Save the service first. Then create an
          add-on for each option and choose this service there.
        </span>
        <label class="vw-field">
          Name
          <input
            class="vw-input"
            name="name"
            autocomplete="off"
            placeholder="e.g. Ice cream booth"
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
          <span class="vw-hint">Lower numbers come first. Equal numbers are sorted by name.</span>
        </label>
        <span class="vw-hint">Bookings that were already made keep the name of the service.</span>
        @if (saveError(); as failure) {
          <div role="alert">
            <p class="problem">{{ errorMessages[failure] }}</p>
            @if (failure === 'signed-out') {
              <a routerLink="/login">Log in again</a>
            }
          </div>
        }
        <button type="submit" class="vw-btn vw-btn--primary start" [disabled]="saving()">
          {{ saving() ? 'Saving service…' : 'Save service' }}
        </button>
      </form>
    }
  `,
  styles: [ADMIN_PAGE_STYLES, 'p { margin: 0; }'],
})
export class AddonGroupEditComponent {
  private readonly addons = inject(AddonService);
  private readonly router = inject(Router);
  /** Missing on /admin/addons/groups/new. */
  private readonly groupId = inject(ActivatedRoute).snapshot.paramMap.get('groupId');
  private readonly submitted = signal(false);

  protected readonly isNew = this.groupId === null;
  protected readonly state = signal<EditState>({ status: this.isNew ? 'ready' : 'loading' });
  protected readonly draft = signal<AddonGroupDraft>(NEW_SERVICE);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<AddonErrorKind | null>(null);
  protected readonly shownProblems = computed<AddonGroupProblems>(() =>
    this.submitted() ? addonGroupProblems(this.draft()) : {},
  );
  protected readonly errorMessages = ADDON_ERROR_MESSAGES;

  constructor() {
    if (!this.isNew) {
      void this.load();
    }
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.addons.getGroup(this.groupId!);
    if (!result.ok) {
      this.state.set({ status: 'error', error: result.error });
      return;
    }
    const { name, description, displayOrder } = result.value;
    this.draft.set({ name, description, displayOrder });
    this.state.set({ status: 'ready' });
  }

  protected change(changes: Partial<AddonGroupDraft>): void {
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
    const values = toAddonGroupValues(this.draft());
    this.saving.set(true);
    try {
      const result = this.groupId
        ? await this.addons.updateGroup(this.groupId, values)
        : await this.addons.createGroup(values);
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
