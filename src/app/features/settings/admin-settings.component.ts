import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { FormsModule } from '@angular/forms';
import { formatPhone, toPhoneDigits } from '../../core/phone';
import { ADMIN_PAGE_STYLES } from '../portal/admin-page.styles';
import { SettingsService, type SettingsErrorKind } from './settings.service';

const ERROR_MESSAGES: Record<SettingsErrorKind, string> = {
  'signed-out': 'Your session has ended. Log in again to continue.',
  forbidden: 'This account does not have administrator access.',
  unavailable: 'Settings are unavailable right now. Try again shortly.',
};

/** Settings that an Admin can change without a new release. */
@Component({
  selector: 'app-admin-settings',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [FormsModule],
  template: `
    <div class="head">
      <div>
        <div class="crumbs">Admin / Settings</div>
        <h1>Settings</h1>
      </div>
    </div>
    @if (saved(); as message) {
      <p class="vw-card info" role="status">{{ message }}</p>
    }
    @if (error(); as failure) {
      <div class="vw-card box" role="alert">
        <p class="problem">{{ messages[failure] }}</p>
        @if (status() === 'failed') {
          <button type="button" class="vw-btn vw-btn--line start" (click)="load()">
            Try again
          </button>
        }
      </div>
    }
    @if (status() === 'loading') {
      <p class="muted" role="status">Loading settings…</p>
    } @else if (status() === 'ready') {
      <form class="vw-card box" novalidate (submit)="save($event)">
        <h2>Business WhatsApp</h2>
        <label class="vw-field">
          WhatsApp number
          <input
            class="vw-input"
            type="tel"
            name="whatsappNumber"
            autocomplete="off"
            placeholder="e.g. 012-345 6789"
            [attr.aria-invalid]="problem() ? true : null"
            [ngModel]="number()"
            (ngModelChange)="number.set($event)"
          />
          @if (problem()) {
            <span class="problem">{{ problem() }}</span>
          }
          <span class="vw-hint">
            The number that customers contact. Add the country code for a number outside Malaysia.
          </span>
        </label>
        <button type="submit" class="vw-btn vw-btn--primary start" [disabled]="saving()">
          {{ saving() ? 'Saving…' : 'Save number' }}
        </button>
      </form>

      <section class="vw-card box" aria-labelledby="publishing-title">
        <h2 id="publishing-title">Invitation publishing</h2>
        <p>
          @if (publishing()) {
            <b>On.</b> Couples can publish their invitations.
          } @else {
            <b>Paused.</b> Couples can prepare and preview their invitations, but cannot publish
            them.
          }
        </p>
        <p class="vw-hint">
          This applies to every event. Invitations that are already published keep working either
          way.
        </p>
        <button
          type="button"
          class="vw-btn vw-btn--line start"
          [disabled]="saving()"
          (click)="setPublishing(!publishing())"
        >
          {{ publishing() ? 'Pause publishing' : 'Turn publishing on' }}
        </button>
      </section>
    }
  `,
  styles: [ADMIN_PAGE_STYLES, 'p { margin: 0; }'],
})
export class AdminSettingsComponent {
  private readonly settings = inject(SettingsService);
  private readonly submitted = signal(false);

  protected readonly status = signal<'loading' | 'ready' | 'failed'>('loading');
  protected readonly number = signal('');
  protected readonly publishing = signal(false);
  protected readonly saving = signal(false);
  /** What was just saved. */
  protected readonly saved = signal('');
  protected readonly error = signal<SettingsErrorKind | null>(null);
  protected readonly problem = computed(() =>
    this.submitted() && !toPhoneDigits(this.number()) ? 'Enter a valid phone number.' : '',
  );
  protected readonly messages = ERROR_MESSAGES;

  constructor() {
    void this.load();
  }

  protected async load(): Promise<void> {
    this.status.set('loading');
    this.error.set(null);
    const [number, publishing] = await Promise.all([
      this.settings.getWhatsappNumber(),
      this.settings.isPublishingEnabled(),
    ]);
    if (number.ok && publishing.ok) {
      this.number.set(number.value ? formatPhone(number.value) : '');
      this.publishing.set(publishing.value);
      this.status.set('ready');
    } else {
      this.error.set(!number.ok ? number.error : !publishing.ok ? publishing.error : null);
      this.status.set('failed');
    }
  }

  protected async save(event: Event): Promise<void> {
    event.preventDefault();
    if (this.saving()) {
      return;
    }
    this.submitted.set(true);
    this.saved.set('');
    this.error.set(null);
    const digits = toPhoneDigits(this.number());
    if (!digits) {
      return;
    }
    this.saving.set(true);
    const result = await this.settings.saveWhatsappNumber(digits);
    if (result.ok) {
      this.number.set(formatPhone(digits));
      this.saved.set('WhatsApp number saved.');
    } else {
      this.error.set(result.error);
    }
    this.saving.set(false);
  }

  protected async setPublishing(enabled: boolean): Promise<void> {
    this.saved.set('');
    this.error.set(null);
    this.saving.set(true);
    const result = await this.settings.savePublishingEnabled(enabled);
    if (result.ok) {
      this.publishing.set(enabled);
      this.saved.set(enabled ? 'Publishing is on.' : 'Publishing is paused.');
    } else {
      this.error.set(result.error);
    }
    this.saving.set(false);
  }
}
