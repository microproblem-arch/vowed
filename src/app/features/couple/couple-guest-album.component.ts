import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { CoupleAlbumService, type AlbumPhoto } from './couple-album.service';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** One guest's photos, a page at a time. The full photo loads only when it is opened. */
@Component({
  selector: 'app-couple-guest-album',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [DatePipe, RouterLink],
  template: `
    <div class="head">
      <div>
        <a class="vw-hint" routerLink="/couple/album" [queryParams]="{ event: eventId }">
          ← All guest albums
        </a>
        <h1>{{ guestName() || 'Guest album' }}</h1>
      </div>
    </div>

    @if (photos().length) {
      <ul class="grid">
        @for (photo of photos(); track photo.id) {
          <li>
            <a class="vw-card photo" [href]="photo.imageUrl" target="_blank" rel="noopener">
              <img
                [src]="photo.thumbnailUrl"
                [alt]="'Photo ' + ($index + 1) + ' from ' + guestName()"
                loading="lazy"
              />
              <span class="vw-hint">{{ photo.sharedAt | date: 'd MMM y, h:mm a' }}</span>
            </a>
          </li>
        }
      </ul>
    }

    @switch (state()) {
      @case ('loading') {
        <p class="vw-hint" role="status">Loading photos…</p>
      }
      @case ('failed') {
        <div class="vw-pane note" role="alert">
          We couldn’t load the photos. Check your connection and try again.
          <button type="button" class="vw-btn vw-btn--line" (click)="loadMore()">Try again</button>
        </div>
      }
      @default {
        @if (!photos().length) {
          <p class="vw-pane note">This album has no photos, or it is no longer available.</p>
        } @else if (hasMore()) {
          <button type="button" class="vw-btn vw-btn--line more" (click)="loadMore()">
            Show more photos
          </button>
        }
      }
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      h1 {
        overflow-wrap: anywhere;
      }

      .grid {
        display: grid;
        gap: 14px;
        grid-template-columns: repeat(auto-fill, minmax(min(45%, 170px), 1fr));
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .photo {
        display: block;
        overflow: hidden;
        text-decoration: none;
      }

      .photo img {
        aspect-ratio: 4 / 5;
        background: var(--v-secondary);
        display: block;
        inline-size: 100%;
        object-fit: cover;
      }

      .photo span {
        display: block;
        padding: 10px 12px;
      }

      .note {
        margin: 0;
      }

      .more {
        align-self: center;
      }
    `,
  ],
})
export class CoupleGuestAlbumComponent {
  private readonly service = inject(CoupleAlbumService);
  private readonly parameters = inject(ActivatedRoute).snapshot.paramMap;
  private readonly guestId = this.parameters.get('guestId') ?? '';
  protected readonly eventId = this.parameters.get('eventId') ?? '';

  protected readonly guestName = signal('');
  protected readonly photos = signal<readonly AlbumPhoto[]>([]);
  protected readonly hasMore = signal(false);
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');

  constructor() {
    void this.loadMore();
    void this.service.getGuestName(this.guestId).then((name) => this.guestName.set(name ?? ''));
  }

  protected async loadMore(): Promise<void> {
    this.state.set('loading');
    const page = await this.service.listPhotos(this.eventId, this.guestId, this.photos().at(-1));
    if (!page) {
      this.state.set('failed');
      return;
    }
    this.photos.update((photos) => [...photos, ...page.photos]);
    this.hasMore.set(page.hasMore);
    this.state.set('ready');
  }
}
