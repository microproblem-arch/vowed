import { inject, InjectionToken } from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { environment } from '../../../environments/environment';

/** The part of Cloudflare's browser API that the security check uses. */
export interface Turnstile {
  render(container: HTMLElement, options: Record<string, unknown>): string | undefined;
  remove(widgetId: string): void;
}

/** The public site key. Without one, no security check is shown or loaded. */
export const TURNSTILE_SITE_KEY = new InjectionToken<string>('Turnstile site key', {
  providedIn: 'root',
  factory: () => environment.turnstileSiteKey,
});

// Cloudflare does not support serving this file from another address.
const SCRIPT_URL = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
const LOAD_TIMEOUT_MS = 15_000;

/** Loads the script once. After a failure, the next call tries again. */
export const LOAD_TURNSTILE = new InjectionToken<() => Promise<Turnstile>>('Turnstile loader', {
  providedIn: 'root',
  factory: () => {
    const document = inject(DOCUMENT);
    let loading: Promise<Turnstile> | null = null;
    return () => {
      loading ??= loadScript(document).catch((error: unknown) => {
        loading = null;
        throw error;
      });
      return loading;
    };
  },
});

function loadScript(document: Document): Promise<Turnstile> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      clearTimeout(timer);
      script.remove();
      reject(new Error('Turnstile could not be loaded.'));
    };
    const timer = setTimeout(fail, LOAD_TIMEOUT_MS);
    script.src = SCRIPT_URL;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      const { turnstile } = window as Window & { turnstile?: Turnstile };
      if (!turnstile) {
        return fail();
      }
      clearTimeout(timer);
      resolve(turnstile);
    };
    document.head.append(script);
  });
}
