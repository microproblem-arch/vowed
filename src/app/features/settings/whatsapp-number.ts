import { type Signal, computed, inject, resource } from '@angular/core';
import { SettingsService } from './settings.service';

/**
 * The business WhatsApp number, for a link in a page. Undefined while it loads. Null when no Admin has
 * entered one or it cannot be read, so the page leaves the link out. Call it from an injection context.
 */
export function injectWhatsappNumber(): Signal<string | null | undefined> {
  const settings = inject(SettingsService);
  const number = resource({
    loader: async () => {
      const result = await settings.getWhatsappNumber();
      return result.ok ? result.value : null;
    },
  });
  return computed(() => number.value());
}
