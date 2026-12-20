import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../shared/ui/icon.component';
import { GuestSessionService } from '../guest-session.service';
import { formatTime, injectGuestText } from '../guest-text';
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
    <div class="grid">
      @for (photo of session.photos(); track photo.id; let index = $index) {
        <figure class="photo">
          <img [src]="photo.objectUrl" [alt]="text().common.photoNumber(index + 1)" />
          <figcaption>{{ text().album.takenBy(time(photo.capturedAt)) }}</figcaption>
        </figure>
      } @empty {
        <p class="vw-pane empty muted">{{ text().album.empty }}</p>
      }
    </div>
    <a [routerLink]="session.photoPath()" class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block">
      <app-icon name="camera" [size]="18" />{{ text().album.addMore }}
    </a>
    <p class="vw-hint center">{{ text().album.privacy }}</p>
    <p class="vw-hint center">{{ text().common[session.photoNote()] }}</p>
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
        border-radius: 16px;
        margin: 0;
        overflow: hidden;
        position: relative;
      }

      .photo img {
        display: block;
        height: 100%;
        object-fit: cover;
        width: 100%;
      }

      figcaption {
        background: linear-gradient(0deg, rgb(20 20 18 / 0.78), rgb(20 20 18 / 0));
        bottom: 0;
        color: #fff;
        font-size: 12px;
        left: 0;
        padding: 24px 10px 10px;
        position: absolute;
        right: 0;
      }

      .empty {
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

  protected time(date: Date): string {
    return formatTime(date, this.language.current());
  }
}
