import { ChangeDetectionStrategy, Component, DestroyRef, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon.component';
import { GuestSessionService } from '../guest-session.service';
import { injectGuestText } from '../guest-text';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

@Component({
  selector: 'app-guest-gallery',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    <header class="row">
      <a
        [routerLink]="session.path('camera')"
        class="vw-pane round"
        [attr.aria-label]="text().common.back"
      >
        <app-icon name="back" [size]="20" />
      </a>
      <h1 class="heading">{{ text().gallery.title }}</h1>
      <span class="spacer"></span>
      <span class="left">{{ text().common.photosLeft(session.photosLeft()) }}</span>
    </header>
    <div class="grid">
      @for (preview of previews(); track preview.url; let index = $index) {
        <button
          type="button"
          class="tile"
          [attr.aria-pressed]="selected().has(index)"
          [disabled]="!selected().has(index) && selected().size >= session.photosLeft()"
          (click)="toggle(index)"
        >
          <img [src]="preview.url" [alt]="text().common.photoNumber(index + 1)" />
          <span class="tick">
            @if (selected().has(index)) {
              <app-icon name="check" [size]="14" [stroke]="3" />
            }
          </span>
        </button>
      } @empty {
        <p class="muted">{{ text().gallery.empty }}</p>
      }
    </div>
    <div class="vw-pane foot">
      <div class="row">
        <b>{{ text().gallery.selected(selected().size) }}</b><span class="spacer"></span>
        <span class="muted">{{
          text().gallery.leftAfter(session.photosLeft() - selected().size)
        }}</span>
      </div>
      <button
        type="button"
        class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
        [disabled]="!selected().size"
        (click)="upload()"
      >
        <app-icon name="upload" [size]="18" />{{ text().gallery.upload(selected().size) }}
      </button>
    </div>
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .heading {
        font-size: 24px;
      }

      .left {
        background: var(--v-primary);
        border-radius: 999px;
        color: var(--v-on-primary);
        font-size: 13px;
        font-weight: 600;
        padding: 8px 12px;
      }

      .grid {
        display: grid;
        gap: 6px;
        grid-template-columns: repeat(3, 1fr);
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
  private readonly router = inject(Router);

  protected readonly previews = signal(
    this.session.pickedFiles().map((file) => ({ file, url: URL.createObjectURL(file) })),
  );
  // Preselect as many photos as the guest has left.
  protected readonly selected = signal(
    new Set(
      this.previews()
        .map((_, index) => index)
        .slice(0, this.session.photosLeft()),
    ),
  );

  constructor() {
    inject(DestroyRef).onDestroy(() =>
      this.previews().forEach((preview) => URL.revokeObjectURL(preview.url)),
    );
  }

  protected toggle(index: number): void {
    this.selected.update((selected) => {
      const next = new Set(selected);
      if (next.has(index)) {
        next.delete(index);
      } else if (next.size < this.session.photosLeft()) {
        next.add(index);
      }
      return next;
    });
  }

  protected upload(): void {
    // TODO: resize large photos (for example to 2048px, JPEG quality 0.85) before upload.
    this.session.enqueue(
      [...this.selected()].map((index) => ({
        image: this.previews()[index].file,
        source: 'gallery' as const,
      })),
    );
    this.session.pickedFiles.set([]);
    void this.router.navigate(this.session.path('upload'));
  }
}
