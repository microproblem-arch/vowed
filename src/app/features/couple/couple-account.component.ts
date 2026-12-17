import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { AuthService } from '../../core/auth/auth.service';
import { COUPLE_PAGE_STYLES } from './couple-page.styles';

/** The signed-in customer's account. Profile changes are made by Dua Dara for now. */
@Component({
  selector: 'app-couple-account',
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <div class="head">
      <div>
        <div class="vw-eyebrow">Your account</div>
        <h1>Account settings</h1>
      </div>
    </div>

    <section class="vw-pane box" aria-labelledby="profile-title">
      <h2 id="profile-title">Profile</h2>
      <label class="vw-field">
        Name
        <input class="vw-input" [value]="name()" disabled />
      </label>
      <p class="vw-hint">
        To change your name, email or password, contact Dua Dara. Self-service changes are coming
        later.
      </p>
    </section>
  `,
  styles: [
    COUPLE_PAGE_STYLES,
    `
      .box {
        display: flex;
        flex-direction: column;
        gap: 14px;
        max-inline-size: 560px;
        padding: 20px 22px;
      }

      p {
        margin: 0;
      }
    `,
  ],
})
export class CoupleAccountComponent {
  private readonly auth = inject(AuthService);

  protected readonly name = computed(() => {
    const state = this.auth.state();
    return state.status === 'authorized' ? state.profile.fullName : '';
  });
}
