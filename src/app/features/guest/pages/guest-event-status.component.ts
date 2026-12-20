import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { LanguageService } from '../../../core/i18n/language.service';
import { IconComponent } from '../../../shared/ui/icon.component';
import type { EventStatus } from '../guest-event-status';
import { injectGuestText } from '../guest-text';
import { GUEST_PAGE_STYLES } from './guest-page.styles';

/** Shown for an event that has ended, was cancelled, does not exist, or could not be loaded. */
@Component({
  selector: 'app-guest-event-status',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [IconComponent],
  template: `
    <section class="vw-pane card center">
      <app-icon name="info" [size]="28" />
      <h1>{{ content().title }}</h1>
      <p class="muted">{{ content().body }}</p>
      @if (status === 'connection-problem') {
        <button
          type="button"
          class="vw-btn vw-btn--primary vw-btn--lg vw-btn--block"
          (click)="reload()"
        >
          {{ text().status.tryAgain }}
        </button>
      }
    </section>
  `,
  styles: [
    GUEST_PAGE_STYLES,
    `
      .card {
        align-items: center;
        display: flex;
        flex-direction: column;
        gap: 14px;
        margin-block: auto;
        padding: 32px 22px;
      }

      h1 {
        font-size: 30px;
      }
    `,
  ],
})
export class GuestEventStatusComponent {
  protected readonly text = injectGuestText();
  protected readonly status: EventStatus = inject(ActivatedRoute).snapshot.data['status'];
  protected readonly content = computed(() => {
    const text = this.text().status;
    return this.status === 'connection-problem'
      ? { title: text.connectionTitle, body: text.connectionBody }
      : { title: text.unavailableTitle, body: text.unavailableBody };
  });

  constructor() {
    // The event's own language is unknown here. New events start in Bahasa Melayu.
    inject(LanguageService).setDefault('ms');
  }

  protected reload(): void {
    location.reload();
  }
}
