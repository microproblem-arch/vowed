import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  computed,
  inject,
  signal,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { formatRm } from '../../core/models/booking.model';
import { WeddingTheme } from '../../core/models/wedding-event.model';
import { PRESETS } from '../guest/camera/camera-presets';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import {
  FEATURE_LABELS,
  PACKAGE_ERROR_MESSAGES,
  formatPrintedInvitations,
  formatStorage,
} from './package-feedback';
import {
  PackageDraft,
  PackageProblems,
  packageProblems,
  toPackageValues,
  toSen,
} from './package-validation';
import {
  PackageService,
  PAUSED_FEATURE,
  STANDARD_FEATURES,
  type PackageErrorKind,
  type PackageFeature,
  type PackageStatus,
} from './package.service';

const FEATURES = (Object.keys(FEATURE_LABELS) as PackageFeature[])
  .filter((id) => id !== PAUSED_FEATURE)
  .map((id) => ({
    id,
    label: FEATURE_LABELS[id],
    isStandard: STANDARD_FEATURES.includes(id),
  }));

const THEMES: readonly { id: WeddingTheme; label: string; background: string; accent: string }[] = [
  { id: 'glasshouse', label: 'Glasshouse', background: '#dce5d6', accent: '#2e4a2b' },
  { id: 'rose', label: 'Rose', background: '#f4e3e7', accent: '#7a3e5b' },
  { id: 'ivory', label: 'Ivory', background: '#efe6d3', accent: '#303b2d' },
];

/** Prices and periods stay empty, because the business has not approved default values. */
const NEW_PACKAGE: PackageDraft = {
  name: '',
  description: '',
  recommendedFor: '',
  priceRm: null,
  uploadDays: null,
  retentionDays: null,
  storageGb: null,
  printedInvitations: 0,
  features: STANDARD_FEATURES,
  themes: [],
  photoFilters: ['original'],
  status: 'hidden',
};

type EditState = { status: 'loading' | 'ready' } | { status: 'error'; error: PackageErrorKind };

/** Creates a package, or edits the one in :packageId. */
@Component({
  selector: 'app-package-edit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink],
  template: `
    @let current = state();
    @let values = draft();
    <div class="head">
      <div>
        <div class="crumbs">
          Admin / Packages / {{ values.name || (isNew ? 'New package' : '') }}
        </div>
        <h1>{{ isNew ? 'Create package' : 'Edit package' }}</h1>
      </div>
      <div class="actions">
        <a routerLink="/admin/packages" class="vw-btn vw-btn--line">Cancel</a>
        @if (current.status === 'ready') {
          <button
            type="submit"
            form="package-form"
            class="vw-btn vw-btn--primary"
            [disabled]="saving()"
          >
            {{ saving() ? 'Saving package…' : 'Save package' }}
          </button>
        }
      </div>
    </div>
    @if (current.status === 'loading') {
      <p class="muted" role="status">Loading package…</p>
    } @else if (current.status === 'error') {
      <div class="vw-card box" role="alert">
        <h2>Package could not be loaded</h2>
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
      @if (saveError(); as failure) {
        <div class="vw-card box" role="alert">
          <h2>Package not saved</h2>
          <p class="problem">{{ errorMessages[failure] }}</p>
          @if (failure === 'signed-out') {
            <a class="vw-btn vw-btn--line start" routerLink="/login">Log in again</a>
          }
        </div>
      }
      <div class="cols">
        <form id="package-form" class="main" novalidate (ngSubmit)="save()">
          <section class="vw-card box">
            <h2>Basics</h2>
            <div class="two">
              <label class="vw-field">
                Package name
                <input
                  class="vw-input"
                  name="name"
                  autocomplete="off"
                  [attr.aria-invalid]="issues.name ? true : null"
                  [ngModel]="values.name"
                  (ngModelChange)="change({ name: $event })"
                />
                @if (issues.name) {
                  <span class="problem">{{ issues.name }}</span>
                }
              </label>
              <label class="vw-field">
                Price per event (RM)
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
            </div>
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
              Recommend for expected attendance
              <input
                class="vw-input"
                name="recommendedFor"
                [attr.aria-invalid]="issues.recommendedFor ? true : null"
                [ngModel]="values.recommendedFor"
                (ngModelChange)="change({ recommendedFor: $event })"
              />
              @if (issues.recommendedFor) {
                <span class="problem">{{ issues.recommendedFor }}</span>
              }
              <span class="vw-hint">
                Guidance such as “Up to 300 guests”. The number of guests is never limited.
              </span>
            </label>
          </section>
          <section class="vw-card box">
            <h2>Printed invitations</h2>
            <label class="vw-field">
              Printed invitations included
              <input
                class="vw-input"
                type="number"
                min="0"
                name="printedInvitations"
                [attr.aria-invalid]="issues.printedInvitations ? true : null"
                [ngModel]="values.printedInvitations"
                (ngModelChange)="change({ printedInvitations: $event })"
              />
              @if (issues.printedInvitations) {
                <span class="problem">{{ issues.printedInvitations }}</span>
              }
              <span class="vw-hint">
                How many printed cards the package includes. Enter 0 for none. Design, printing and
                delivery are arranged with the customer on WhatsApp.
              </span>
            </label>
          </section>
          <section class="vw-card box">
            <div class="row">
              <h2>Event periods</h2>
              <span class="vw-hint">Counted from the event date · couples can’t change them</span>
            </div>
            <div class="two">
              <label class="vw-field">
                Guest upload period (days)
                <input
                  class="vw-input"
                  type="number"
                  min="0"
                  name="uploadDays"
                  [attr.aria-invalid]="issues.uploadDays ? true : null"
                  [ngModel]="values.uploadDays"
                  (ngModelChange)="change({ uploadDays: $event })"
                />
                @if (issues.uploadDays) {
                  <span class="problem">{{ issues.uploadDays }}</span>
                }
                <span class="vw-hint">0 closes uploads at the end of the event day</span>
              </label>
              <label class="vw-field">
                Album retention (days)
                <input
                  class="vw-input"
                  type="number"
                  min="1"
                  name="retentionDays"
                  [attr.aria-invalid]="issues.retentionDays ? true : null"
                  [ngModel]="values.retentionDays"
                  (ngModelChange)="change({ retentionDays: $event })"
                />
                @if (issues.retentionDays) {
                  <span class="problem">{{ issues.retentionDays }}</span>
                }
                <span class="vw-hint">Must be longer than the upload period</span>
              </label>
            </div>
          </section>
          <section class="vw-card box">
            <h2>Features included</h2>
            <div class="checks" role="group" aria-label="Features included">
              @for (feature of features; track feature.id) {
                <label class="check">
                  <input
                    type="checkbox"
                    [checked]="values.features.includes(feature.id)"
                    [disabled]="feature.isStandard"
                    (change)="change({ features: toggled(values.features, feature.id) })"
                  />
                  {{ feature.label }}
                </label>
              }
            </div>
            <span class="vw-hint"
              >The QR code and album download are always included. The website does not mention
              downloads until they work.</span
            >
            @if (issues.features) {
              <span class="problem">{{ issues.features }}</span>
            }
            <h2 class="sub-heading">Photo styles</h2>
            <div class="checks" role="group" aria-label="Photo styles">
              @for (style of photoStyles; track style.key) {
                <label class="check">
                  <input
                    type="checkbox"
                    [checked]="values.photoFilters.includes(style.key)"
                    [disabled]="style.key === 'original'"
                    (change)="change({ photoFilters: toggled(values.photoFilters, style.key) })"
                  />
                  {{ style.name }}
                </label>
              }
            </div>
            <span class="vw-hint">Original is always included.</span>
            <h2 class="sub-heading">Wedding themes</h2>
            <div class="checks" role="group" aria-label="Wedding themes">
              @for (theme of themes; track theme.id) {
                <label class="check">
                  <input
                    type="checkbox"
                    [checked]="values.themes.includes(theme.id)"
                    (change)="change({ themes: toggled(values.themes, theme.id) })"
                  />
                  <span
                    class="swatch"
                    [style.background]="theme.background"
                    [style.border-color]="theme.accent"
                  ></span>
                  {{ theme.label }}
                </label>
              }
            </div>
            @if (issues.themes) {
              <span class="problem">{{ issues.themes }}</span>
            }
          </section>
          <section class="vw-card box row">
            <div>
              <h2>Availability</h2>
              <div class="vw-hint">
                Active packages are on sale. Hidden ones can only be assigned by an admin. Inactive
                ones can’t be sold, and events already sold keep working.
              </div>
            </div>
            <div class="segmented" role="group" aria-label="Availability">
              @for (option of availabilityOptions; track option.value) {
                <button
                  type="button"
                  [attr.aria-pressed]="values.status === option.value"
                  (click)="change({ status: option.value })"
                >
                  {{ option.label }}
                </button>
              }
            </div>
          </section>
        </form>
        <aside class="aside">
          <section class="preview">
            <div class="preview-eyebrow">HOW COUPLES SEE IT</div>
            <div class="vw-serif preview-name">{{ values.name || 'New package' }}</div>
            <div class="lines">
              One wedding event<br />
              @if (values.recommendedFor) {
                {{ values.recommendedFor }}<br />
              }
              @if (values.printedInvitations) {
                {{ formatPrintedInvitations(values.printedInvitations) }}<br />
              }
              @for (feature of includedFeatures(); track feature.id) {
                {{ feature.label }}<br />
              }
              Photo styles: {{ values.photoFilters.length }} · themes: {{ values.themes.length
              }}<br />
              Guest uploads for {{ values.uploadDays ?? '–' }} days after the event<br />
              Album kept for {{ values.retentionDays ?? '–' }} days after the event
              @if (values.storageGb) {
                <br />{{ formatStorage(values.storageGb) }}
              }
            </div>
            <div class="vw-serif price">{{ priceLabel() }}</div>
          </section>
          <section class="vw-card box">
            <h2>Storage limit</h2>
            <label class="vw-field">
              Storage per event (GB)
              <input
                class="vw-input"
                type="number"
                min="1"
                name="storage"
                form="package-form"
                [attr.aria-invalid]="issues.storageGb ? true : null"
                [ngModel]="values.storageGb"
                (ngModelChange)="change({ storageGb: $event })"
              />
              @if (issues.storageGb) {
                <span class="problem">{{ issues.storageGb }}</span>
              }
            </label>
            <p class="muted small">
              Guests can’t upload once the event reaches this limit. As a guide, 1 GB holds about
              650 photos of 1.5 MB.
            </p>
            <span class="vw-hint">
              Customers see this limit when they compare packages and in their booking.
            </span>
          </section>
        </aside>
      </div>
    }
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .main {
        display: flex;
        flex: 999 1 520px;
        flex-direction: column;
        gap: 16px;
        min-width: 0;
      }

      .aside {
        display: flex;
        flex: 1 1 320px;
        flex-direction: column;
        gap: 16px;
      }

      .three {
        display: grid;
        gap: 12px;
        grid-template-columns: repeat(auto-fit, minmax(180px, 1fr));
      }

      .checks {
        display: flex;
        flex-wrap: wrap;
        gap: 10px;
      }

      .sub-heading {
        font-size: 13px;
      }

      .check {
        align-items: center;
        background: var(--v-surface);
        border: 1px solid var(--v-primary);
        border-radius: 12px;
        display: flex;
        font-size: 14px;
        font-weight: 600;
        gap: 10px;
        min-height: 44px;
        padding: 0 12px;
      }

      .check input {
        accent-color: var(--v-primary);
        height: 18px;
        width: 18px;
      }

      .check:has(:disabled) {
        color: var(--v-text-muted);
      }

      .swatch {
        border: 1px solid;
        border-radius: 6px;
        height: 22px;
        width: 22px;
      }

      .segmented {
        background: var(--v-secondary);
        border-radius: 12px;
        display: grid;
        gap: 4px;
        grid-template-columns: repeat(3, 1fr);
        padding: 4px;
      }

      .segmented button {
        background: transparent;
        border: 0;
        border-radius: 10px;
        color: var(--v-text-muted);
        cursor: pointer;
        font-weight: 600;
        height: 40px;
        padding: 0 18px;
      }

      .segmented button[aria-pressed='true'] {
        background: var(--v-primary);
        color: var(--v-on-primary);
      }

      .preview {
        background: var(--v-primary);
        border-radius: 16px;
        color: var(--v-on-primary);
        display: flex;
        flex-direction: column;
        gap: 10px;
        padding: 22px;
      }

      .preview-eyebrow {
        color: var(--v-accent);
        font-size: 12px;
        font-weight: 600;
        letter-spacing: 0.16em;
      }

      .preview-name {
        font-size: 32px;
      }

      .lines {
        color: var(--v-on-primary-muted);
        font-size: 14px;
        line-height: 1.75;
      }

      .price {
        font-size: 26px;
      }

      p {
        line-height: 1.55;
        margin: 0;
      }
    `,
  ],
})
export class PackageEditComponent {
  private readonly packages = inject(PackageService);
  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  /** Missing on /admin/packages/new. */
  private readonly packageId = inject(ActivatedRoute).snapshot.paramMap.get('packageId');
  private readonly submitted = signal(false);

  protected readonly isNew = this.packageId === null;
  protected readonly formatPrintedInvitations = formatPrintedInvitations;
  protected readonly formatStorage = formatStorage;
  protected readonly state = signal<EditState>({ status: this.isNew ? 'ready' : 'loading' });
  protected readonly draft = signal<PackageDraft>(NEW_PACKAGE);
  protected readonly saving = signal(false);
  protected readonly saveError = signal<PackageErrorKind | null>(null);
  /** Problems appear after the first attempt to save, then update while the Admin types. */
  protected readonly shownProblems = computed<PackageProblems>(() =>
    this.submitted() ? packageProblems(this.draft()) : {},
  );
  protected readonly includedFeatures = computed(() =>
    FEATURES.filter(({ id }) => this.draft().features.includes(id)),
  );
  protected readonly priceLabel = computed(() => {
    const { priceRm } = this.draft();
    return priceRm === null ? 'Price not set' : formatRm(toSen(priceRm));
  });

  protected readonly errorMessages = PACKAGE_ERROR_MESSAGES;
  protected readonly features = FEATURES;
  protected readonly photoStyles = PRESETS;
  protected readonly themes = THEMES;
  protected readonly availabilityOptions: readonly { value: PackageStatus; label: string }[] = [
    { value: 'active', label: 'Active' },
    { value: 'hidden', label: 'Hidden' },
    { value: 'inactive', label: 'Inactive' },
  ];

  constructor() {
    if (!this.isNew) {
      void this.load();
    }
  }

  protected async load(): Promise<void> {
    this.state.set({ status: 'loading' });
    const result = await this.packages.getPackage(this.packageId!);
    if (!result.ok) {
      this.state.set({ status: 'error', error: result.error });
      return;
    }
    const { id, priceSen, ...values } = result.value;
    this.draft.set({ ...values, priceRm: priceSen / 100 });
    this.state.set({ status: 'ready' });
  }

  protected change(changes: Partial<PackageDraft>): void {
    this.draft.update((draft) => ({ ...draft, ...changes }));
  }

  protected toggled<T>(selected: readonly T[], item: T): T[] {
    return selected.includes(item)
      ? selected.filter((other) => other !== item)
      : [...selected, item];
  }

  protected async save(): Promise<void> {
    if (this.saving()) {
      return;
    }
    this.submitted.set(true);
    this.saveError.set(null);
    if (Object.keys(this.shownProblems()).length > 0) {
      afterNextRender(() => this.showFirstProblem(), { injector: this.injector });
      return;
    }

    const values = toPackageValues(this.draft());
    this.saving.set(true);
    try {
      const result = this.packageId
        ? await this.packages.updatePackage(this.packageId, values)
        : await this.packages.createPackage(values);
      if (result.ok) {
        await this.router.navigateByUrl('/admin/packages', {
          state: { savedPackageName: values.name },
        });
      } else {
        this.saveError.set(result.error);
      }
    } finally {
      this.saving.set(false);
    }
  }

  private showFirstProblem(): void {
    const host = this.host.nativeElement;
    const invalidField = host.querySelector<HTMLElement>('[aria-invalid="true"]');
    if (invalidField) {
      invalidField.focus();
    } else {
      host.querySelector('.problem')?.scrollIntoView({ block: 'center' });
    }
  }
}
