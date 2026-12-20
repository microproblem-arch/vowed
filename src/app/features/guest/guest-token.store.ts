import { Injectable } from '@angular/core';

const KEY_PREFIX = 'vowed.guest.';

/**
 * The secret that identifies this browser's guest, one per event. Whoever holds it acts as that
 * guest, so never log it or put it in a URL.
 */
@Injectable({ providedIn: 'root' })
export class GuestTokenStore {
  // Keeps the guest for this visit when storage is unavailable, such as in private browsing.
  private readonly memory = new Map<string, string>();

  read(slug: string): string | null {
    const remembered = this.memory.get(slug) ?? null;
    try {
      return localStorage.getItem(KEY_PREFIX + slug) ?? remembered;
    } catch {
      return remembered;
    }
  }

  /** Creates and keeps 256 random bits in the format the backend expects. */
  create(slug: string): string {
    const bytes = crypto.getRandomValues(new Uint8Array(32));
    const token = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
    this.memory.set(slug, token);
    try {
      localStorage.setItem(KEY_PREFIX + slug, token);
    } catch {
      // The copy in memory works until the page is reloaded.
    }
    return token;
  }

  remove(slug: string): void {
    this.memory.delete(slug);
    try {
      localStorage.removeItem(KEY_PREFIX + slug);
    } catch {
      // Nothing was stored.
    }
  }
}
