import { Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AuthService } from '../../core/auth/auth.service';
import { SESSION_NOTICE_STYLES } from './session-notice.styles';

/** Shown while the login cannot be verified. The session stays stored and can resume. */
@Component({
  selector: 'app-connection-problem',
  imports: [RouterLink],
  host: { class: 'vowed-surface vowed-backdrop' },
  template: `
    <section class="vw-pane" role="alert">
      <h1>Connection problem</h1>
      <p>
        Vowed cannot check your login right now. You have not been logged out. Check your internet
        connection and try again.
      </p>
      <button
        class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
        type="button"
        [disabled]="checking()"
        (click)="auth.recheck()"
      >
        {{ checking() ? 'Checking…' : 'Try again' }}
      </button>
      <a class="vw-btn vw-btn--line vw-btn--lg vw-btn--block" routerLink="/login">
        Go to the login page
      </a>
    </section>
  `,
  styles: SESSION_NOTICE_STYLES,
})
export class ConnectionProblemComponent {
  protected readonly auth = inject(AuthService);
  protected readonly checking = computed(() => this.auth.state().status === 'checking');
}
