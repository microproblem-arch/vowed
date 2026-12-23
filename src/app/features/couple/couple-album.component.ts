import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
  untracked,
} from '@angular/core';
import { RouterLink } from '@angular/router';
import { CoupleAlbumService, type GuestAlbum } from './couple-album.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** One card per guest who shared something. The backend counts and groups; photos load per album. */
@Component({
  selector: 'app-couple-album',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, RouterLink],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Guest album</h1>
      </div>
    </div>
    <app-couple-event-state />

    @if (albums().length) {
      <p class="vw-hint count">
        {{ total() }} {{ total() === 1 ? 'guest has' : 'guests have' }} shared
      </p>
      <ul class="grid">
        @for (album of albums(); track album.guestId) {
          <li>
            <a class="vw-card album" [routerLink]="[eventId(), album.guestId]">
              <span class="previews">
                @for (url of album.previewUrls; track url) {
                  <img [src]="url" alt="" loading="lazy" />
                }
              </span>
              <b>{{ album.guestName }}</b>
              <span class="vw-hint">{{ countLabel(album) }}</span>
            </a>
          </li>
        }
      </ul>
    }

    @if (eventId()) {
      @switch (state()) {
        @case ('loading') {
          <p class="vw-hint" role="status">Loading guest albums…</p>
        }
        @case ('failed') {
          <div class="vw-pane note" role="alert">
            We couldn’t load the albums. Check your connection and try again.
            <button type="button" class="vw-btn vw-btn--line" (click)="loadMore()">
              Try again
            </button>
          </div>
        }
        @default {
          @if (!albums().length) {
            <p class="vw-pane note">
              No photos yet. After you publish, an album appears for each guest who shares one.
            </p>
          } @else if (albums().length < total()) {
            <button type="button" class="vw-btn vw-btn--line more" (click)="loadMore()">
              Show more guests
            </button>
          }
        }
      }
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .grid {
        display: grid;
        gap: 14px;
        grid-template-columns: repeat(auto-fill, minmax(min(100%, 220px), 1fr));
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .album {
        color: var(--v-text);
        display: flex;
        flex-direction: column;
        gap: 4px;
        overflow: hidden;
        overflow-wrap: anywhere;
        padding: 12px;
        text-decoration: none;
      }

      .previews {
        aspect-ratio: 3 / 2;
        border-radius: 10px;
        display: flex;
        gap: 3px;
        margin-block-end: 6px;
        overflow: hidden;
      }

      .previews img {
        background: var(--v-secondary);
        block-size: 100%;
        flex: 1;
        min-inline-size: 0;
        object-fit: cover;
      }

      .count,
      .note {
        margin: 0;
      }

      .more {
        align-self: center;
      }
    `,
  ],
})
export class CoupleAlbumComponent {
  private readonly service = inject(CoupleAlbumService);
  private readonly store = inject(CoupleEventStore);

  /** Null once the album period has ended. */
  protected readonly eventId = computed(() => {
    const event = this.store.selected();
    return event && event.stage !== 'ended' ? event.id : null;
  });
  protected readonly albums = signal<readonly GuestAlbum[]>([]);
  protected readonly total = signal(0);
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');

  constructor() {
    effect(() => {
      if (this.eventId()) {
        untracked(() => {
          this.albums.set([]);
          this.total.set(0);
          void this.loadMore();
        });
      }
    });
  }

  protected async loadMore(): Promise<void> {
    const eventId = this.eventId();
    if (!eventId) {
      return;
    }
    this.state.set('loading');
    const page = await this.service.listAlbums(eventId, this.albums().length);
    if (eventId !== this.eventId()) {
      return; // Another event was loaded meanwhile.
    }
    if (!page) {
      this.state.set('failed');
      return;
    }
    // A guest who shares for the first time moves the pages, so an album could arrive twice.
    const known = new Set(this.albums().map((album) => album.guestId));
    this.albums.update((albums) => [
      ...albums,
      ...page.albums.filter((album) => !known.has(album.guestId)),
    ]);
    this.total.set(page.total);
    this.state.set('ready');
  }

  protected countLabel({ photoCount, videoCount }: GuestAlbum): string {
    const photos = photoCount === 1 ? '1 photo' : `${photoCount} photos`;
    if (!videoCount) {
      return photos;
    }
    return `${photos} · ${videoCount === 1 ? '1 video' : `${videoCount} videos`}`;
  }
}
