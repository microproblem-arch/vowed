import { ChangeDetectionStrategy, Component } from '@angular/core';
import { RouterOutlet } from '@angular/router';

/**
 * Guest layout: phone-width column over the pre-blurred venue backdrop.
 * The backdrop is a ~3 KB pre-blurred WebP, so no backdrop-filter is needed on the page.
 */
@Component({
  selector: 'vw-guest-shell',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [RouterOutlet],
  template: `
    <div class="vw-backdrop"><img src="/images/vowed/venue-blur.webp" alt="" /></div>
    <main class="column"><router-outlet /></main>`,
  styles: `
    :host { position: relative; display: block; min-height: 100dvh; background: var(--v-bg); }
    .vw-backdrop { position: fixed; }
    .column { position: relative; max-width: 480px; margin: 0 auto; min-height: 100dvh; box-sizing: border-box; }
  `,
})
export class GuestShell {}
