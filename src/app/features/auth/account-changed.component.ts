import { Component, computed, input } from '@angular/core';
import { RouterLink } from '@angular/router';
import { PORTAL_PATH_BY_ROLE, type PortalRole } from '../../core/auth/portal-role';
import { SESSION_NOTICE_STYLES } from './session-notice.styles';

/** Explains that another account logged in, because a browser holds one Vowed login at a time. */
@Component({
  selector: 'app-account-changed',
  imports: [RouterLink],
  host: { class: 'vowed-surface vowed-backdrop' },
  template: `
    <section class="vw-pane" role="alert">
      <h1>Another account is now logged in</h1>
      <p>
        {{ account().fullName }} logged in to Vowed in another tab or window of this browser. A
        browser keeps one Vowed login at a time, so the previous account was replaced.
      </p>
      <!-- A plain link loads the page again, so nothing of the previous account stays in memory. -->
      <a class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block" [href]="portalUrl()">
        Continue as {{ account().fullName }}
      </a>
      <a class="vw-btn vw-btn--line vw-btn--lg vw-btn--block" routerLink="/login">
        Log in with another account
      </a>
      <p>To use two accounts at the same time, use another browser or a private window.</p>
    </section>
  `,
  styles: SESSION_NOTICE_STYLES,
})
export class AccountChangedComponent {
  readonly account = input.required<{ fullName: string; role: PortalRole }>();
  protected readonly portalUrl = computed(() => `/${PORTAL_PATH_BY_ROLE[this.account().role]}`);
}
