import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { ActivatedRoute, RouterLink } from '@angular/router';
import { IconComponent } from '../../../shared/ui/icon.component';
import { GuestSessionService } from '../guest-session.service';
import { injectGuestText } from '../guest-text';

export type BlockedReason = 'limit' | 'closed';

/** Shown instead of the camera when the guest has no photos left or sharing has ended. */
@Component({
  selector: 'app-guest-blocked',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent, RouterLink],
  template: `
    <div class="photo"><img src="/images/vowed/sample-photo-d.webp" alt="" /></div>
    <div class="topbar">
      <a [routerLink]="session.path('home')" class="round" [attr.aria-label]="text().blocked.close">
        <app-icon name="close" [size]="20" />
      </a>
      <span class="pill">
        {{ reason === 'limit' ? text().common.photosLeft(0) : text().blocked.closedPill }}
      </span>
    </div>
    <section class="sheet" aria-live="polite">
      <span class="well"
        ><app-icon [name]="reason === 'limit' ? 'check' : 'lock'" [size]="28"
      /></span>
      @if (reason === 'limit') {
        <div class="vw-eyebrow">{{ text().blocked.limitEyebrow }}</div>
        <h1>{{ text().blocked.limitTitle(session.photosPerGuest()) }}</h1>
        <p class="muted">{{ text().blocked.limitBody }}</p>
        <div class="note">{{ text().blocked.limitNote }}</div>
      } @else {
        <div class="vw-eyebrow">{{ text().blocked.closedEyebrow }}</div>
        <h1>{{ text().blocked.closedTitle }}</h1>
        <p class="muted">{{ text().blocked.closedBody }}</p>
        <div class="note">{{ text().blocked.closedNote }}</div>
      }
      <a
        [routerLink]="session.path('album')"
        class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
      >
        <app-icon name="dashboard" [size]="18" />{{ text().blocked.viewAlbum }}
      </a>
      @if (session.event()?.acceptsWishes) {
        <a [routerLink]="session.path('wish')" class="vw-btn vw-btn--line vw-btn--lg vw-btn--block">
          <app-icon name="pen" [size]="18" />{{ text().blocked.leaveWish }}
        </a>
      }
      <a [routerLink]="session.path('home')" class="link">{{ text().common.backHome }}</a>
    </section>
  `,
  styles: `
    :host {
      background: #161714;
      display: block;
      inset: 0;
      overflow: auto;
      position: fixed;
    }

    .photo {
      border-radius: 0 0 28px 28px;
      height: 76%;
      left: 0;
      overflow: hidden;
      position: absolute;
      right: 0;
      top: 0;
    }

    .photo img {
      filter: grayscale(0.6) brightness(0.45) blur(2px);
      height: 100%;
      object-fit: cover;
      object-position: 50% 35%;
      width: 100%;
    }

    .topbar {
      align-items: center;
      color: var(--v-on-primary);
      display: flex;
      justify-content: space-between;
      left: 16px;
      position: absolute;
      right: 16px;
      top: 16px;
    }

    .round {
      align-items: center;
      background: rgb(22 23 20 / 0.5);
      border-radius: 22px;
      color: inherit;
      display: flex;
      height: 44px;
      justify-content: center;
      width: 44px;
    }

    .pill {
      background: rgb(22 23 20 / 0.55);
      border-radius: 999px;
      font-size: 13px;
      font-weight: 600;
      padding: 9px 14px;
    }

    .sheet {
      background: var(--v-bg);
      border-radius: 28px;
      bottom: max(12px, env(safe-area-inset-bottom));
      box-shadow: 0 -10px 40px rgb(0 0 0 / 0.25);
      display: flex;
      flex-direction: column;
      gap: 12px;
      left: 12px;
      margin: 0 auto;
      max-width: 456px;
      padding: 26px 22px 20px;
      position: absolute;
      right: 12px;
    }

    .well {
      align-items: center;
      background: var(--v-secondary);
      border-radius: 30px;
      color: var(--v-primary);
      display: flex;
      height: 60px;
      justify-content: center;
      width: 60px;
    }

    h1 {
      font-family: var(--v-font-serif);
      font-size: 32px;
      font-weight: 500;
      line-height: 1.1;
      margin: 0;
    }

    .muted {
      color: var(--v-text-muted);
      font-size: 15px;
      line-height: 1.5;
      margin: 0;
    }

    .note {
      background: var(--v-secondary);
      border-radius: 12px;
      font-size: 13px;
      line-height: 1.45;
      padding: 10px 12px;
    }

    .link {
      font-size: 14px;
      font-weight: 600;
      padding: 8px 0;
      text-align: center;
    }
  `,
})
export class GuestBlockedComponent {
  protected readonly session = inject(GuestSessionService);
  protected readonly text = injectGuestText();
  protected readonly reason: BlockedReason =
    inject(ActivatedRoute).snapshot.data['reason'] ?? 'limit';
}
