import { ChangeDetectionStrategy, Component, computed, signal } from '@angular/core';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';
import { GuestPhoto, SAMPLE_GUEST_PHOTOS } from './couple-sample';

/** Every guest photo for the selected event. Only the couple sees other guests' photos. */
@Component({
  selector: 'app-couple-album',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Guest album</h1>
      </div>
      <app-sample-badge label="Sample photos" />
    </div>

    <div class="row">
      <div class="filters" role="group" aria-label="Filter photos by guest">
        @for (guest of guests; track guest) {
          <button
            class="vw-tab"
            type="button"
            [attr.aria-pressed]="selectedGuest() === guest"
            (click)="selectedGuest.set(guest)"
          >
            {{ guest }}
          </button>
        }
      </div>
      <span class="vw-hint">{{ visible().length }} photos</span>
    </div>

    @if (visible().length) {
      <ul class="grid">
        @for (photo of visible(); track $index) {
          <li class="vw-card photo">
            <img [src]="photo.src" [alt]="photo.alt" loading="lazy" />
            <div class="caption">
              <b>{{ photo.guestName }}</b>
              <span class="vw-hint">{{ photo.style }} · {{ photo.time }}</span>
            </div>
          </li>
        }
      </ul>
    } @else {
      <p class="vw-pane note">No photos yet. They appear here as guests share them.</p>
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .filters {
        display: flex;
        flex-wrap: wrap;
        gap: 8px;
      }

      .grid {
        display: grid;
        gap: 14px;
        grid-template-columns: repeat(auto-fill, minmax(190px, 1fr));
        list-style: none;
        margin: 0;
        padding: 0;
      }

      .photo {
        overflow: hidden;
      }

      img {
        aspect-ratio: 4 / 5;
        display: block;
        inline-size: 100%;
        object-fit: cover;
      }

      .caption {
        display: flex;
        flex-direction: column;
        font-size: 14px;
        gap: 2px;
        padding: 10px 12px;
      }

      .note {
        margin: 0;
      }
    `,
  ],
})
export class CoupleAlbumComponent {
  private readonly photos: readonly GuestPhoto[] = SAMPLE_GUEST_PHOTOS;
  protected readonly guests = [
    'All guests',
    ...new Set(this.photos.map((photo) => photo.guestName)),
  ];
  protected readonly selectedGuest = signal(this.guests[0]);
  protected readonly visible = computed(() =>
    this.selectedGuest() === this.guests[0]
      ? this.photos
      : this.photos.filter((photo) => photo.guestName === this.selectedGuest()),
  );
}
