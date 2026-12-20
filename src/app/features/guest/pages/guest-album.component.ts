import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../shared/ui/icon.component';
import type { GuestPhoto, GuestProblem } from '../guest-api';
import { GuestSessionService } from '../guest-session.service';
import { formatTime, injectGuestText, problemText } from '../guest-text';
import { PhotoUploadService } from '../photo-upload.service';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

/** The guest's own photos only. Other guests' photos are never shown here. */
@Component({
  selector: 'app-guest-album',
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
      <span class="vw-eyebrow">{{ text().album.eyebrow }}</span>
    </header>
    <h1 class="heading">
      {{ text().album.title }}<br /><span class="vw-serif name">{{ session.guestName() }}</span>
    </h1>
    @if (uploads.unfinishedCount(); as count) {
      <a [routerLink]="session.path('upload')" class="vw-pane notice">
        {{ text().upload.unfinished(count) }}
      </a>
    }
    <div class="grid" [attr.aria-busy]="loading()">
      @for (photo of photos(); track photo.id; let index = $index) {
        <a class="photo" [href]="photo.imageUrl" target="_blank" rel="noopener">
          <img
            [src]="photo.thumbnailUrl"
            [alt]="text().common.photoNumber(index + 1)"
            loading="lazy"
          />
          <span class="time">{{ text().album.takenBy(time(photo.sharedAt)) }}</span>
        </a>
      } @empty {
        @if (!loading() && !problem()) {
          <p class="vw-pane notice muted">{{ text().album.empty }}</p>
        }
      }
    </div>
    @if (loading()) {
      <p class="muted center">{{ text().album.loading }}</p>
    } @else if (problem(); as problem) {
      <div class="problem" role="alert">{{ problemText(text().problems, problem) }}</div>
      <button type="button" class="vw-btn vw-btn--line" (click)="loadMore()">
        {{ text().status.tryAgain }}
      </button>
    } @else if (hasMore()) {
      <button type="button" class="vw-btn vw-btn--line" (click)="loadMore()">
        {{ text().album.more }}
      </button>
    }
    <a [routerLink]="session.photoPath()" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">
      <app-icon name="camera" [size]="18" />{{ text().album.addMore }}
    </a>
    <p class="vw-hint center">{{ text().album.privacy }}</p>
    @if (session.event()?.isSample) {
      <p class="vw-hint center">{{ text().common.demoNote }}</p>
    }
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .heading {
        font-size: 30px;
      }

      .name {
        font-style: italic;
      }

      .grid {
        display: grid;
        gap: 10px;
        grid-template-columns: 1fr 1fr;
      }

      .photo {
        aspect-ratio: 3 / 4;
        background: var(--v-secondary);
        border-radius: 16px;
        overflow: hidden;
        position: relative;
      }

      .photo img {
        display: block;
        height: 100%;
        object-fit: cover;
        width: 100%;
      }

      .time {
        background: linear-gradient(0deg, rgb(20 20 18 / 0.78), rgb(20 20 18 / 0));
        bottom: 0;
        color: #fff;
        font-size: 12px;
        left: 0;
        padding: 24px 10px 10px;
        position: absolute;
        right: 0;
      }

      .notice {
        grid-column: span 2;
        padding: 18px;
      }
    `,
  ],
})
export class GuestAlbumComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  private readonly language = inject(LanguageService);

  protected readonly uploads = inject(PhotoUploadService);

  protected readonly photos = signal<readonly GuestPhoto[]>([]);
  protected readonly hasMore = signal(false);
  protected readonly loading = signal(false);
  protected readonly problem = signal<GuestProblem | null>(null);
  protected readonly problemText = problemText;

  constructor() {
    void this.loadMore();
  }

  protected async loadMore(): Promise<void> {
    this.loading.set(true);
    this.problem.set(null);
    const result = await this.session.listPhotos(this.photos().at(-1)?.id);
    this.loading.set(false);
    if (result.ok) {
      this.photos.update((photos) => [...photos, ...result.value.photos]);
      this.hasMore.set(result.value.hasMore);
    } else {
      this.problem.set(result.problem);
    }
  }

  protected time(date: Date): string {
    return formatTime(date, this.language.current());
  }
}
