import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { LANGUAGE_OPTIONS, LanguageService } from '../../core/i18n/language.service';

const GROUP_LABEL = { ms: 'Bahasa', en: 'Language' } as const;

/** BM / EN toggle. The choice is remembered on this device. */
@Component({
  selector: 'app-language-switch',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { role: 'group', '[attr.aria-label]': 'groupLabel()' },
  template: `
    @for (option of options; track option.code) {
      <button
        type="button"
        [attr.aria-pressed]="language.current() === option.code"
        [attr.lang]="option.code"
        [title]="option.name"
        (click)="language.choose(option.code)"
      >
        {{ option.label }}
      </button>
    }
  `,
  styles: `
    :host {
      background: var(--v-glass);
      border: 1px solid var(--v-glass-border);
      border-radius: var(--v-radius-pill);
      display: inline-flex;
      gap: 2px;
      padding: 3px;
    }

    button {
      background: transparent;
      border: 0;
      border-radius: var(--v-radius-pill);
      color: var(--v-text-muted);
      cursor: pointer;
      font-size: 13px;
      font-weight: 600;
      letter-spacing: 0.06em;
      min-block-size: 38px;
      min-inline-size: 44px;
      padding: 0 12px;
    }

    button[aria-pressed='true'] {
      background: var(--v-primary);
      color: var(--v-on-primary);
    }
  `,
})
export class LanguageSwitchComponent {
  protected readonly language = inject(LanguageService);
  protected readonly options = LANGUAGE_OPTIONS;
  protected readonly groupLabel = computed(() => GROUP_LABEL[this.language.current()]);
}
