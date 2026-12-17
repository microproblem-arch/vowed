import { ChangeDetectionStrategy, Component } from '@angular/core';
import { SampleBadgeComponent } from '../../shared/ui/sample-badge.component';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';

/**
 * Business settings, shown read-only. Every value here is an open business decision, so nothing
 * can be saved until the settings contract exists.
 */
@Component({
  selector: 'app-admin-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SampleBadgeComponent],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Settings</div>
        <h1>Settings</h1>
      </div>
      <app-sample-badge label="Sample · read only" />
    </div>

    <div class="cols">
      <section class="vw-card box panel" aria-labelledby="business-title">
        <h2 id="business-title">Business</h2>
        <label class="vw-field">
          Business name
          <input class="vw-input" value="Dua Dara" disabled />
        </label>
        <label class="vw-field">
          WhatsApp number
          <input class="vw-input" placeholder="To be confirmed" disabled />
        </label>
        <label class="vw-field">
          Support email
          <input class="vw-input" placeholder="To be confirmed" disabled />
        </label>
      </section>

      <section class="vw-card box panel" aria-labelledby="defaults-title">
        <h2 id="defaults-title">Event defaults</h2>
        <label class="vw-field">
          Default invitation language
          <select class="vw-input" disabled>
            <option>Bahasa Melayu</option>
          </select>
        </label>
        <label class="vw-field">
          Photo retention after the wedding
          <input class="vw-input" placeholder="To be confirmed" disabled />
        </label>
        <label class="vw-field">
          Storage watch threshold
          <input class="vw-input" value="80%" disabled />
        </label>
      </section>
    </div>

    <p class="vw-card info">
      Settings are read-only until their backend exists. Prices, retention periods and contact
      details are still being decided.
    </p>
  `,
  styles: [
    ADMIN_PAGE_STYLES,
    `
      .panel {
        flex: 1 1 320px;
      }

      .info {
        margin: 0;
      }
    `,
  ],
})
export class AdminSettingsComponent {}
