import { TestBed } from '@angular/core/testing';
import { LanguageService } from '../../core/i18n/language.service';
import { injectPublicText } from './public-text';

describe('public text', () => {
  beforeEach(() => localStorage.clear());

  it.each([
    ['en', 'All photos together share the storage of your package.'],
    ['ms', 'Semua gambar berkongsi storan pakej anda.'],
  ] as const)('explains the photo limit without a vague rule in %s', (language, answer) => {
    TestBed.inject(LanguageService).choose(language);
    const text = JSON.stringify(TestBed.runInInjectionContext(injectPublicText)());
    expect(text).toContain(answer);
    expect(text).not.toMatch(/fair use|penggunaan berpatutan/i);
  });
});
