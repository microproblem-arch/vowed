import { Component, DestroyRef, ElementRef, inject, signal, viewChild } from '@angular/core';
import { LOAD_TURNSTILE, TURNSTILE_SITE_KEY, type Turnstile } from './turnstile';

/** 'left' means that the page was left meanwhile. The token is missing when no check is set up. */
export type HumanCheckResult =
  { status: 'passed'; token?: string } | { status: 'failed' | 'not-loaded' | 'left' };

// Only for the invisible part. Someone who has to tick a box can take their time.
const CHECK_TIMEOUT_MS = 30_000;
// Cloudflare's normal box is at least this wide, which is too much for the card on a small phone.
const NORMAL_WIDTH_PX = 300;

/**
 * Cloudflare's security check. It stays invisible unless Cloudflare wants the person to do something.
 * Supabase Auth verifies the token, so this component protects nothing by itself.
 */
@Component({
  selector: 'app-human-check',
  template: `
    @if (needsPerson()) {
      <p role="status">Please complete this security check to continue.</p>
    }
    <div #container></div>
  `,
  styles: `
    p {
      font-size: 14px;
      margin: 0 0 8px;
    }
  `,
})
export class HumanCheckComponent {
  private readonly siteKey = inject(TURNSTILE_SITE_KEY);
  private readonly load = inject(LOAD_TURNSTILE);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);
  private readonly container = viewChild.required<ElementRef<HTMLElement>>('container');
  protected readonly needsPerson = signal(false);
  private stop: (result: HumanCheckResult) => void = () => undefined;

  constructor() {
    if (this.siteKey) {
      // Loading early makes the first check faster. check() reports a failure.
      this.load().catch(() => undefined);
    }
    this.destroyRef.onDestroy(() => this.stop({ status: 'left' }));
  }

  /** Runs a new check. A token works once and expires, so ask for one directly before each request. */
  async check(): Promise<HumanCheckResult> {
    if (!this.siteKey) {
      return { status: 'passed' };
    }
    let turnstile: Turnstile;
    try {
      turnstile = await this.load();
    } catch {
      return { status: this.destroyRef.destroyed ? 'left' : 'not-loaded' };
    }
    return this.destroyRef.destroyed ? { status: 'left' } : this.run(turnstile);
  }

  private run(turnstile: Turnstile): Promise<HumanCheckResult> {
    return new Promise((resolve) => {
      let widgetId: string | undefined;
      let finished = false;
      const finish = (result: HumanCheckResult) => {
        if (finished) {
          return;
        }
        finished = true;
        clearTimeout(timer);
        this.needsPerson.set(false);
        if (widgetId) {
          turnstile.remove(widgetId);
        }
        resolve(result);
      };
      const fail = () => finish({ status: 'failed' });
      const timer = setTimeout(fail, CHECK_TIMEOUT_MS);
      this.stop = finish;
      // While the check is invisible, this component has no width of its own.
      const columnWidth = this.host.nativeElement.parentElement?.clientWidth ?? 0;

      widgetId = turnstile.render(this.container().nativeElement, {
        sitekey: this.siteKey,
        appearance: 'interaction-only',
        size: columnWidth < NORMAL_WIDTH_PX ? 'compact' : 'flexible',
        theme: 'light',
        language: 'en',
        retry: 'never',
        'response-field': false,
        callback: (token: string) => finish({ status: 'passed', token }),
        'before-interactive-callback': () => {
          clearTimeout(timer);
          this.needsPerson.set(true);
        },
        'error-callback': () => {
          fail();
          return true;
        },
        'timeout-callback': fail,
        'expired-callback': fail,
        'unsupported-callback': fail,
      });
      if (!widgetId) {
        fail();
      } else if (finished) {
        turnstile.remove(widgetId);
      }
    });
  }
}

export const HUMAN_CHECK_MESSAGE = {
  failed: 'The security check did not pass. Try again.',
  'not-loaded':
    'The security check could not load. Check your connection and any ad blocker, then try again, or contact us on WhatsApp.',
};
