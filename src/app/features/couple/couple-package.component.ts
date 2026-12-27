import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { WEDDING_THEME_NAMES } from '../../core/models/wedding-event.model';
import { IconComponent } from '../../shared/ui/icon.component';
import { PRESETS } from '../guest/camera/camera-presets';
import { FEATURE_LABELS } from '../packages/package-feedback';
import type { CoupleEvent } from './couple-event.service';
import { CoupleEventStateComponent } from './couple-event-state.component';
import { CoupleEventStore } from './couple-event.store';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** What the selected event includes. The storage limit is shown with the packages, not here yet. */
@Component({
  selector: 'app-couple-package',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [CoupleEventStateComponent, DatePipe, IconComponent, RouterLink],
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Selected event</div>
        <h1>Your package</h1>
      </div>
    </div>
    <app-couple-event-state />

    @if (store.selected(); as event) {
      <div class="cols">
        <section class="vw-pane box wide">
          <div class="vw-serif package-name">{{ event.packageName }}</div>
          <ul>
            @for (feature of event.features; track feature) {
              <li>
                <app-icon name="check" [size]="18" [stroke]="2.4" />{{ featureLabels[feature] }}
              </li>
            }
          </ul>
          @if (hasComingLater(event)) {
            <p class="vw-hint">
              {{
                event.features.includes('video') ? 'Videos and album downloads' : 'Album downloads'
              }}
              are still being built and cannot be used yet.
            </p>
          }
          <dl class="facts">
            @if (event.printedInvitations > 0) {
              <div>
                <dt>Printed invitations</dt>
                <dd>{{ event.printedInvitations.toLocaleString() }}</dd>
              </div>
            }
            <div>
              <dt>Invitation themes</dt>
              <dd>{{ themesOf(event) }}</dd>
            </div>
            <div>
              <dt>Photo styles for guests</dt>
              <dd>{{ stylesOf(event) }}</dd>
            </div>
            <div>
              <dt>Guests can share until</dt>
              <dd>{{ event.uploadsEndOn | date: 'd MMMM y' }}</dd>
            </div>
            <div>
              <dt>Album kept until</dt>
              <dd>{{ event.retentionEndsOn | date: 'd MMMM y' }}</dd>
            </div>
          </dl>
        </section>
        <div class="narrow">
          <p class="vw-pane note">
            To upgrade the package of this event, contact Dua Dara. Each event has its own booking,
            package and album.
          </p>
          <a routerLink="/couple/bookings" class="vw-btn vw-btn--line">See your bookings</a>
        </div>
      </div>
    }
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .package-name {
        font-size: 48px;
        font-weight: 500;
        line-height: 1.05;
      }

      ul {
        column-gap: 20px;
        display: grid;
        grid-template-columns: repeat(auto-fit, minmax(min(100%, 200px), 1fr));
        list-style: none;
        margin: 0;
        padding: 0;
      }

      li {
        align-items: center;
        display: flex;
        font-size: 14px;
        gap: 10px;
        padding: 7px 0;
      }

      li app-icon {
        color: var(--v-primary);
      }

      p {
        margin: 0;
      }
    `,
  ],
})
export class CouplePackageComponent {
  protected readonly store = inject(CoupleEventStore);
  protected readonly featureLabels = FEATURE_LABELS;

  protected hasComingLater({ features }: CoupleEvent): boolean {
    return features.includes('video') || features.includes('download');
  }

  protected themesOf({ themes }: CoupleEvent): string {
    return themes.map((theme) => WEDDING_THEME_NAMES[theme]).join(', ');
  }

  protected stylesOf({ photoFilters }: CoupleEvent): string {
    return PRESETS.filter(({ key }) => photoFilters.includes(key))
      .map(({ name }) => name)
      .join(', ');
  }
}
