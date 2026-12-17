import { Injectable, computed, signal } from '@angular/core';

export type Language = 'ms' | 'en';

export const LANGUAGE_OPTIONS: readonly { code: Language; label: string; name: string }[] = [
  { code: 'ms', label: 'BM', name: 'Bahasa Melayu' },
  { code: 'en', label: 'EN', name: 'English' },
];

const STORAGE_KEY = 'vowed.language';

/**
 * The person's display language. An explicit choice wins and is remembered on this device;
 * otherwise the area's default applies (for guests, the language the couple set for the event).
 */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly chosen = signal<Language | null>(readStoredLanguage());
  private readonly fallback = signal<Language>('en');

  readonly current = computed(() => this.chosen() ?? this.fallback());

  /** Sets the language used until the person chooses one themselves. */
  setDefault(language: Language): void {
    this.fallback.set(language);
  }

  choose(language: Language): void {
    this.chosen.set(language);
    try {
      localStorage.setItem(STORAGE_KEY, language);
    } catch {
      // Storage can be unavailable (private browsing, blocked cookies). The choice still applies
      // for this visit, so there is nothing to recover.
    }
  }
}

function readStoredLanguage(): Language | null {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    return LANGUAGE_OPTIONS.some((option) => option.code === stored) ? (stored as Language) : null;
  } catch {
    return null;
  }
}
