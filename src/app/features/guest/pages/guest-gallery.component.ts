import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon.component';
import { GuestSessionService, MAX_PHOTOS_PER_PICK } from '../guest-session.service';
import { injectGuestText } from '../guest-text';
import { PhotoUploadService } from '../photo-upload.service';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

interface Preview {
  readonly file: File;
  readonly url: string;
  readonly isSelected: boolean;
  /** The browser could not show the file, so it cannot be sent either. */
  readonly isUnreadable: boolean;
}

@Component({
  selector: 'app-guest-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    <header class="row">
      <a
        [routerLink]="session.path('home')"
        class="vw-pane round"
        [attr.aria-label]="text().common.back"
      >
        <app-icon name="back" [size]="20" />
      </a>
      <h1 class="heading">{{ text().gallery.title }}</h1>
    </header>
    <label class="vw-btn vw-btn--line pick">
      <input type="file" accept="image/*" multiple (change)="pick($event)" />
      <app-icon name="album" [size]="18" />{{ text().gallery.pick }}
    </label>
    <p class="vw-hint center">{{ text().gallery.limit(limit) }}</p>
    @if (session.leftOutCount(); as leftOut) {
      <p class="notice" role="alert">
        {{ text().gallery.leftOut(session.pickedFiles().length, leftOut) }}
      </p>
    }
    @if (unreadableCount(); as count) {
      <p class="problem" role="alert">{{ text().gallery.unreadable(count) }}</p>
    }
    <div class="grid">
      @for (preview of previews(); track preview.url; let index = $index) {
        <button
          type="button"
          class="tile"
          [attr.aria-pressed]="preview.isSelected"
          [disabled]="preview.isUnreadable"
          (click)="change(preview, { isSelected: !preview.isSelected })"
        >
          <img
            [src]="preview.url"
            [alt]="text().common.photoNumber(index + 1)"
            (error)="change(preview, { isUnreadable: true, isSelected: false })"
          />
          <span class="tick">
            @if (preview.isSelected) {
              <app-icon name="check" [size]="14" [stroke]="3" />
            }
          </span>
        </button>
      } @empty {
        <p class="muted none">{{ text().gallery.empty }}</p>
      }
    </div>
    <div class="vw-pane foot">
      <b>{{ text().gallery.selected(selected().length) }}</b>
      <button
        type="button"
        class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
        [disabled]="!selected().length"
        (click)="upload()"
      >
        <app-icon name="upload" [size]="18" />{{ text().gallery.upload(selected().length) }}
      </button>
    </div>
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .heading {
        font-size: 24px;
      }

      .pick {
        position: relative;
      }

      .pick:focus-within {
        outline: 3px solid var(--v-primary);
        outline-offset: 2px;
      }

      .pick input {
        block-size: 1px;
        inline-size: 1px;
        opacity: 0;
        position: absolute;
      }

      .notice {
        background: var(--v-warning-soft);
        border-radius: 12px;
        color: var(--v-text);
        font-size: 14px;
        line-height: 1.45;
        padding: 10px 12px;
      }

      .grid {
        display: grid;
        gap: 6px;
        grid-template-columns: repeat(3, 1fr);
      }

      .none {
        grid-column: 1 / -1;
      }

      .tile {
        aspect-ratio: 1;
        background: var(--v-secondary);
        border: 0;
        border-radius: 12px;
        cursor: pointer;
        overflow: hidden;
        padding: 0;
        position: relative;
      }

      .tile img {
        display: block;
        height: 100%;
        object-fit: cover;
        width: 100%;
      }

      .tile[aria-pressed='true'] {
        outline: 3px solid var(--v-primary);
        outline-offset: -3px;
      }

      .tile[aria-pressed='true'] img {
        opacity: 0.82;
      }

      .tile:disabled {
        cursor: not-allowed;
      }

      .tile:disabled img {
        opacity: 0.45;
      }

      .tick {
        align-items: center;
        background: rgb(34 35 32 / 0.25);
        border: 2px solid #fff;
        border-radius: 13px;
        box-sizing: border-box;
        color: var(--v-on-primary);
        display: flex;
        height: 26px;
        justify-content: center;
        position: absolute;
        right: 6px;
        top: 6px;
        width: 26px;
      }

      .tile[aria-pressed='true'] .tick {
        background: var(--v-primary);
        border: 0;
      }

      .foot {
        bottom: 12px;
        display: flex;
        flex-direction: column;
        gap: 10px;
        margin-top: auto;
        padding: 14px 16px;
        position: sticky;
      }
    `,
  ],
})
export class GuestGalleryComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  private readonly uploads = inject(PhotoUploadService);
  private readonly router = inject(Router);

  protected readonly limit = MAX_PHOTOS_PER_PICK;
  protected readonly previews = signal<readonly Preview[]>([]);
  protected readonly selected = computed(() =>
    this.previews().filter((preview) => preview.isSelected),
  );
  protected readonly unreadableCount = computed(
    () => this.previews().filter((preview) => preview.isUnreadable).length,
  );

  constructor() {
    if (!this.session.event()?.acceptsGallery) {
      void this.router.navigate(this.session.photoPath(), { replaceUrl: true });
      return;
    }
    this.showPickedFiles();
    inject(DestroyRef).onDestroy(() => this.releasePreviews());
  }

  protected pick(event: Event): void {
    this.session.pickFiles((event.target as HTMLInputElement).files);
    this.showPickedFiles();
  }

  protected change(preview: Preview, change: Partial<Preview>): void {
    this.previews.update((previews) =>
      previews.map((item) => (item.url === preview.url ? { ...item, ...change } : item)),
    );
  }

  protected upload(): void {
    this.uploads.add(
      this.selected().map(({ file }) => ({ file, source: 'gallery', filter: 'original' })),
    );
    this.session.clearPickedFiles();
    void this.router.navigate(this.session.path('upload'));
  }

  private showPickedFiles(): void {
    this.releasePreviews();
    this.previews.set(
      this.session.pickedFiles().map((file) => ({
        file,
        url: URL.createObjectURL(file),
        isSelected: true,
        isUnreadable: false,
      })),
    );
  }

  private releasePreviews(): void {
    this.previews().forEach((preview) => URL.revokeObjectURL(preview.url));
  }
}
