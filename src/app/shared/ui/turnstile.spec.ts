import { DOCUMENT } from '@angular/common';
import { TestBed } from '@angular/core/testing';
import { onTestFinished, vi } from 'vitest';
import { LOAD_TURNSTILE } from './turnstile';

describe('LOAD_TURNSTILE', () => {
  const page = document.implementation.createHTMLDocument();
  const scripts = () => page.head.querySelectorAll('script');
  let load: () => Promise<unknown>;

  beforeEach(() => {
    page.head.replaceChildren();
    TestBed.configureTestingModule({ providers: [{ provide: DOCUMENT, useValue: page }] });
    load = TestBed.inject(LOAD_TURNSTILE);
  });

  it('loads the script once, and only when it is needed', async () => {
    const turnstile = { render: vi.fn(), remove: vi.fn() };
    vi.stubGlobal('turnstile', turnstile);
    onTestFinished(() => void vi.unstubAllGlobals());
    expect(scripts()).toHaveLength(0);

    const both = Promise.all([load(), load()]);
    expect(scripts()).toHaveLength(1);
    expect(scripts()[0].src).toMatch(/^https:\/\/challenges\.cloudflare\.com\//);
    scripts()[0].dispatchEvent(new Event('load'));
    await expect(both).resolves.toEqual([turnstile, turnstile]);
  });

  it('tries again after the script was blocked', async () => {
    const blocked = load();
    scripts()[0].dispatchEvent(new Event('error'));
    await expect(blocked).rejects.toThrow();
    expect(scripts()).toHaveLength(0);

    load().catch(() => undefined);
    expect(scripts()).toHaveLength(1);
  });

  it('gives up on a script that never answers', async () => {
    vi.useFakeTimers();
    onTestFinished(() => void vi.useRealTimers());
    const unanswered = expect(load()).rejects.toThrow();
    await vi.advanceTimersByTimeAsync(15_000);
    await unanswered;
    expect(scripts()).toHaveLength(0);
  });
});
