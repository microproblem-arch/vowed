import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { RouterOutlet } from '@angular/router';
import { LanguageService } from '../../core/i18n/language.service';
import { LanguageSwitchComponent } from '../../shared/ui/language-switch.component';

/**
 * Guest layout: a phone-width column over the pre-blurred venue backdrop. The backdrop is a small
 * pre-blurred image, so the page needs no backdrop-filter.
 */
@Component({
  selector: 'app-guest-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [LanguageSwitchComponent, RouterOutlet],
  host: { '[attr.lang]': 'language.current()' },
  template: `
    <div class="vw-backdrop"><img src="/images/vowed/venue-blur.webp" alt="" /></div>
    <div class="column">
      <div class="language"><app-language-switch /></div>
      <main><router-outlet /></main>
    </div>
  `,
  styles: `
    :host {
      background: var(--v-bg);
      display: block;
      min-block-size: 100dvh;
      position: relative;
    }

    .vw-backdrop {
      position: fixed;
    }

    .column {
      display: flex;
      flex-direction: column;
      margin: 0 auto;
      max-inline-size: 480px;
      min-block-size: 100dvh;
      position: relative;
    }

    .language {
      display: flex;
      justify-content: flex-end;
      padding: 12px 16px 0;
    }

    main {
      display: flex;
      flex: 1;
      flex-direction: column;
    }
  `,
})
export class GuestShellComponent {
  protected readonly language = inject(LanguageService);
}
