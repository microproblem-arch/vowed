import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { SAMPLE_PACKAGES } from '../../core/data/sample-bookings';
import {
  PackageFeature,
  PackageStatus,
  formatRm,
  suggestedStorageGb,
} from '../../core/models/booking.model';
import { WeddingTheme } from '../../core/models/wedding-event.model';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

const FEATURES: readonly { id: PackageFeature; label: string }[] = [
  { id: 'invitation', label: 'Digital invitation' },
  { id: 'qr', label: 'QR code' },
  { id: 'camera', label: 'Guest camera · 8 presets' },
  { id: 'wishes', label: 'Guest wishes' },
  { id: 'guestAlbum', label: 'Personal guest album' },
  { id: 'download', label: 'Album download' },
];

const THEMES: readonly { id: WeddingTheme; label: string; background: string; accent: string }[] = [
  { id: 'glasshouse', label: 'Glasshouse', background: '#dce5d6', accent: '#2e4a2b' },
  { id: 'rose', label: 'Rose', background: '#f4e3e7', accent: '#7a3e5b' },
  { id: 'ivory', label: 'Ivory', background: '#efe6d3', accent: '#303b2d' },
];

const RETENTION_MONTHS = [3, 6, 12] as const;

/** Create or edit a package. Saving waits for the package backend, so it is disabled for now. */
@Component({
  selector: 'app-package-edit',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule, RouterLink, SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Packages / {{ name() || 'New package' }}</div>
        <h1>{{ isNew ? 'Create package' : 'Edit package' }}</h1>
      </div>
      <div class="actions">
        <app-sample-badge label="Sample values · saving not connected" />
        <a routerLink=".." class="vw-btn vw-btn--line">Cancel</a>
        <button type="button" class="vw-btn vw-btn--primary" disabled>Save package</button>
      </div>
    </div>
    <div class="cols">
      <form class="main">
        <section class="vw-card box">
          <h2>Basics</h2>
          <div class="two">
            <label class="vw-field">
              Package name
              <input
                class="vw-input"
                name="name"
                [ngModel]="name()"
                (ngModelChange)="name.set($event)"
              />
            </label>
            <label class="vw-field">
              Price per event (RM)
              <input
                class="vw-input"
                type="number"
                min="0"
                name="price"
                [ngModel]="priceRm()"
                (ngModelChange)="priceRm.set(+$event)"
              />
              <span class="vw-hint">Payment is confirmed manually.</span>
            </label>
          </div>
          <label class="vw-field">
            Description
            <textarea
              class="vw-input"
              name="description"
              rows="2"
              [ngModel]="description"
            ></textarea>
          </label>
          <label class="vw-field">
            Recommend for expected attendance
            <input class="vw-input" name="recommendedFor" [ngModel]="recommendedFor" />
            <span class="vw-hint">
              Used when Dua Dara matches a customer’s requirements to a package.
            </span>
          </label>
        </section>
        <section class="vw-card box">
          <div class="row">
            <h2>Event capacity</h2>
            <span class="vw-hint">Fixed per event · couples can’t change it</span>
          </div>
          <div class="three">
            <label class="vw-field">
              Guest capacity
              <input
                class="vw-input"
                type="number"
                min="1"
                name="capacity"
                [ngModel]="capacity()"
                (ngModelChange)="capacity.set(+$event)"
              />
              <span class="vw-hint">Guests who can join the album</span>
            </label>
            <label class="vw-field">
              Photos per guest
              <input
                class="vw-input"
                type="number"
                min="1"
                name="photos"
                [ngModel]="photos()"
                (ngModelChange)="photos.set(+$event)"
              />
              <span class="vw-hint">Shown as “photos left”</span>
            </label>
            <label class="vw-field">
              Album retention
              <select
                class="vw-input"
                name="retention"
                [ngModel]="retention()"
                (ngModelChange)="retention.set(+$event)"
              >
                @for (months of retentionOptions; track months) {
                  <option [ngValue]="months">{{ months }} months</option>
                }
              </select>
            </label>
          </div>
        </section>
        <section class="vw-card box">
          <h2>Features included</h2>
          <div class="checks">
            @for (feature of features; track feature.id) {
              <label class="check">
                <input type="checkbox" [checked]="selectedFeatures.has(feature.id)" />
                {{ feature.label }}
              </label>
            }
          </div>
          <h2 class="sub-heading">Wedding themes</h2>
          <div class="checks">
            @for (theme of themes; track theme.id) {
              <label class="check">
                <input type="checkbox" [checked]="selectedThemes.has(theme.id)" />
                <span
                  class="swatch"
                  [style.background]="theme.background"
                  [style.border-color]="theme.accent"
                ></span>
                {{ theme.label }}
              </label>
            }
          </div>
        </section>
        <section class="vw-card box row">
          <div>
            <h2>Availability</h2>
            <div class="vw-hint">
              Hidden packages can still be assigned by an admin, but aren’t shown on the website.
            </div>
          </div>
          <div class="segmented" role="group" aria-label="Availability">
            @for (option of availabilityOptions; track option.value) {
              <button
                type="button"
                [attr.aria-pressed]="availability() === option.value"
                (click)="availability.set(option.value)"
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
          <div class="vw-serif preview-name">{{ name() || 'New package' }}</div>
          <div class="lines">
            One wedding event<br />Up to {{ capacity() }} guests can join<br />{{ photos() }} photos
            per guest<br />Camera with 8 photo styles<br />Invitation in 3 themes · guest wishes<br />
            Album kept for {{ retention() }} months
          </div>
          <div class="vw-serif price">{{ priceLabel() }}</div>
        </section>
        <section class="vw-card box">
          <div class="row">
            <h2>Internal allocation</h2>
            <span class="admin-only">Admin only</span>
          </div>
          <label class="vw-field">
            Storage per event (GB)
            <input
              class="vw-input"
              type="number"
              min="1"
              name="storage"
              [ngModel]="storage() ?? suggested()"
              (ngModelChange)="storage.set(+$event)"
            />
          </label>
          <p class="muted small">
            Suggested:
            <b>{{ capacity() }} guests × {{ photos() }} photos × 1.5 MB ≈ {{ suggested() }} GB</b>.
            At this size the album can’t fill up while guests stay within capacity.
          </p>
          <span class="vw-hint">Never shown to couples. Photo size is a system estimate.</span>
        </section>
      </aside>
    </div>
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
        grid-template-columns: 1fr 1fr;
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
  // SAMPLE: load the package by :packageId from the backend once it exists.
  private readonly existing = SAMPLE_PACKAGES.find(
    (item) => item.id === inject(ActivatedRoute).snapshot.paramMap.get('packageId'),
  );
  protected readonly isNew = !this.existing;

  protected readonly name = signal(this.existing?.name ?? '');
  protected readonly priceRm = signal((this.existing?.priceSen ?? 0) / 100);
  protected readonly description = this.existing?.description ?? '';
  protected readonly recommendedFor = this.existing?.recommendedFor ?? '';
  protected readonly capacity = signal(this.existing?.guestCapacity ?? 150);
  protected readonly photos = signal(this.existing?.photosPerGuest ?? 15);
  protected readonly retention = signal<number>(this.existing?.retentionMonths ?? 6);
  protected readonly availability = signal<PackageStatus>(this.existing?.status ?? 'hidden');
  protected readonly storage = signal<number | null>(this.existing?.internalStorageGb ?? null);
  protected readonly selectedFeatures = new Set(this.existing?.features ?? []);
  protected readonly selectedThemes = new Set(this.existing?.themes ?? []);

  protected readonly features = FEATURES;
  protected readonly themes = THEMES;
  protected readonly retentionOptions = RETENTION_MONTHS;
  protected readonly availabilityOptions: readonly { value: PackageStatus; label: string }[] = [
    { value: 'active', label: 'Active' },
    { value: 'hidden', label: 'Hidden' },
  ];

  protected readonly suggested = computed(() => suggestedStorageGb(this.capacity(), this.photos()));
  protected readonly priceLabel = computed(() => formatRm(this.priceRm() * 100));
}
