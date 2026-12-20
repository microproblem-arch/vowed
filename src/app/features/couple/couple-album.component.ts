import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { ActivatedRoute, Router, RouterLink } from '@angular/router';
import { CoupleAlbumService, type AlbumEvent, type GuestAlbum } from './couple-album.service';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** One card per guest who shared something. The backend counts and groups; photos load per album. */
@Component({
  selector: 'app-couple-album',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterLink],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Photos from your guests</div>
        <h1>Guest album</h1>
      </div>
      @if (events().length > 1) {
        <label class="vw-field">
          Event
          <select class="vw-input" (change)="chooseEvent($event)">
            @for (event of events(); track event.id) {
              <option [value]="event.id" [selected]="event.id === eventId()">
                {{ event.name }}
              </option>
            }
          </select>
        </label>
      } @else if (events()[0]; as event) {
        <span class="vw-hint">{{ event.name }}</span>
      }
    </div>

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

    @switch (state()) {
      @case ('loading') {
        <p class="vw-hint" role="status">Loading guest albums…</p>
      }
      @case ('failed') {
        <div class="vw-pane note" role="alert">
          We couldn’t load the albums. Check your connection and try again.
          <button type="button" class="vw-btn vw-btn--line" (click)="retry()">Try again</button>
        </div>
      }
      @default {
        @if (!events().length) {
          <p class="vw-pane note">
            Guest albums appear here after your invitation is published and guests share photos.
          </p>
        } @else if (!albums().length) {
          <p class="vw-pane note">No photos yet. An album appears for each guest who shares one.</p>
        } @else if (albums().length < total()) {
          <button type="button" class="vw-btn vw-btn--line more" (click)="loadMore()">
            Show more guests
          </button>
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
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);

  protected readonly events = signal<readonly AlbumEvent[]>([]);
  protected readonly eventId = signal('');
  protected readonly albums = signal<readonly GuestAlbum[]>([]);
  protected readonly total = signal(0);
  protected readonly state = signal<'loading' | 'ready' | 'failed'>('loading');

  constructor() {
    void this.loadEvents();
  }

  protected retry(): void {
    void (this.events().length ? this.loadMore() : this.loadEvents());
  }

  protected chooseEvent(change: Event): void {
    const event = (change.target as HTMLSelectElement).value;
    this.eventId.set(event);
    this.albums.set([]);
    this.total.set(0);
    // Keeps the choice after a refresh, and when coming back from an album.
    void this.router.navigate([], { relativeTo: this.route, queryParams: { event } });
    void this.loadMore();
  }

  protected async loadMore(): Promise<void> {
    const eventId = this.eventId();
    this.state.set('loading');
    const page = await this.service.listAlbums(eventId, this.albums().length);
    if (eventId !== this.eventId()) {
      return; // Another event was chosen meanwhile.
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

  private async loadEvents(): Promise<void> {
    this.state.set('loading');
    const events = await this.service.listEvents();
    if (!events) {
      this.state.set('failed');
      return;
    }
    this.events.set(events);
    const linked = this.route.snapshot.queryParamMap.get('event');
    const selected = events.find((event) => event.id === linked) ?? events[0];
    if (!selected) {
      this.state.set('ready');
      return;
    }
    this.eventId.set(selected.id);
    await this.loadMore();
  }
}
