import { TestBed } from '@angular/core/testing';
import { LanguageService } from './language.service';

describe('LanguageService', () => {
  beforeEach(() => localStorage.clear());

  it('uses the area default until the person chooses', () => {
    const language = TestBed.inject(LanguageService);
    expect(language.current()).toBe('en');

    language.setDefault('ms');
    expect(language.current()).toBe('ms');
  });

  it('prefers and remembers the person’s choice over the default', () => {
    const language = TestBed.inject(LanguageService);
    language.choose('en');
    language.setDefault('ms');

    expect(language.current()).toBe('en');
    expect(localStorage.getItem('vowed.language')).toBe('en');
  });

  it('restores a remembered choice', () => {
    localStorage.setItem('vowed.language', 'ms');
    expect(TestBed.inject(LanguageService).current()).toBe('ms');
  });

  it('ignores an unknown remembered value', () => {
    localStorage.setItem('vowed.language', 'fr');
    expect(TestBed.inject(LanguageService).current()).toBe('en');
  });
});
