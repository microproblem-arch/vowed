import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon.component';
import { GuestSessionService } from '../guest-session.service';
import { injectGuestText } from '../guest-text';
import { PhotoUploadService } from '../photo-upload.service';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

@Component({
  selector: 'app-guest-home',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    <header class="row">
      <span class="monogram vw-serif" aria-hidden="true">
        {{ session.bride().charAt(0) }}<span class="amp">&amp;</span>{{ session.groom().charAt(0) }}
      </span>
    </header>
    <div>
      <p class="muted">{{ text().home.greeting(session.guestName()) }}</p>
      <h1 class="title">
        {{ text().home.title }}<br /><span class="vw-serif">{{ session.coupleNames() }}</span>
      </h1>
    </div>

    @if (session.photoPage() === 'camera') {
      <a [routerLink]="session.path('camera')" class="hero">
        <span class="well"><app-icon name="camera" [size]="26" /></span>
        <span>
          <b>{{ text().home.takePhoto }}</b><br /><small>{{ text().home.openCamera }}</small>
        </span>
      </a>
    } @else if (session.photoPage() === 'uploads-closed') {
      <p class="vw-pane closed">
        {{ session.event()?.sharingEnded ? text().problems.sharingEnded : text().blocked.offTitle }}
      </p>
    }

    <div class="grid">
      @if (session.event()?.acceptsGallery) {
        <a [routerLink]="session.path('gallery')" class="vw-pane tile">
          <app-icon name="album" [size]="20" /><b>{{ text().home.gallery }}</b>
          <small>{{ text().home.galleryHint }}</small>
        </a>
      }
      <a [routerLink]="session.path('album')" class="vw-pane tile">
        <app-icon name="dashboard" [size]="20" /><b>{{ text().home.album }}</b>
        <small>{{ text().home.albumHint }}</small>
      </a>
      @if (session.event()?.acceptsWishes) {
        <a [routerLink]="session.path('wish')" class="vw-pane tile wide">
          <app-icon name="pen" [size]="20" /><b>{{ text().home.wish }}</b>
          <small>{{ text().home.wishHint }}</small>
        </a>
      }
    </div>

    <div class="vw-pane summary">
      <div class="row">
        <b>{{ text().home.yourPhotos }}</b><span class="spacer"></span>
        <span class="muted">{{ text().common.photosShared(session.photosShared()) }}</span>
      </div>
      @if (uploads.unfinishedCount(); as count) {
        <a [routerLink]="session.path('upload')">{{ text().upload.unfinished(count) }}</a>
      }
      @if (session.event()?.isSample) {
        <span class="vw-hint">{{ text().common.demoNote }}</span>
      }
    </div>
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .monogram {
        font-size: 26px;
      }

      .title {
        font-size: 30px;
        margin-top: 4px;
      }

      .title span {
        font-size: 34px;
      }

      .hero {
        align-items: center;
        background: var(--v-primary);
        border-radius: 22px;
        color: var(--v-on-primary);
        display: flex;
        font-size: 17px;
        gap: 16px;
        padding: 20px;
        text-decoration: none;
      }

      .hero small {
        color: var(--v-on-primary-muted);
        font-size: 13px;
      }

      .well {
        align-items: center;
        background: rgb(247 243 233 / 0.14);
        border-radius: 28px;
        display: flex;
        height: 56px;
        justify-content: center;
        width: 56px;
      }

      .grid {
        display: grid;
        gap: 12px;
        grid-template-columns: 1fr 1fr;
      }

      .tile {
        color: var(--v-text);
        display: flex;
        flex-direction: column;
        font-size: 15px;
        gap: 6px;
        min-height: 110px;
        padding: 16px;
        text-decoration: none;
      }

      .tile small {
        color: var(--v-text-subtle);
        font-size: 12px;
      }

      .wide {
        grid-column: span 2;
        min-height: auto;
      }

      .closed {
        font-size: 15px;
        line-height: 1.5;
        padding: 16px 18px;
      }

      .summary {
        display: flex;
        flex-direction: column;
        gap: 8px;
        padding: 16px 18px;
      }
    `,
  ],
})
export class GuestHomeComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly uploads = inject(PhotoUploadService);
  protected readonly text = injectGuestText();
}
