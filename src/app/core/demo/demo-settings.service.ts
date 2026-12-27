import { Injectable } from '@angular/core';
import type { SettingsResult, SettingsService } from '../../features/settings/settings.service';

/** The public members of SettingsService, so the demo stand-in must keep the same contract. */
type SettingsApi = { [K in keyof SettingsService]: SettingsService[K] };

/** In-memory settings for the client demo. Changes last until the page is reloaded. */
@Injectable()
export class DemoSettingsService implements SettingsApi {
  private whatsappNumber: string | null = null;
  private publishingEnabled = true;

  async getWhatsappNumber(): Promise<SettingsResult<string | null>> {
    return { ok: true, value: this.whatsappNumber };
  }

  async saveWhatsappNumber(digits: string): Promise<SettingsResult<void>> {
    this.whatsappNumber = digits;
    return { ok: true, value: undefined };
  }

  async isPublishingEnabled(): Promise<SettingsResult<boolean>> {
    return { ok: true, value: this.publishingEnabled };
  }

  async savePublishingEnabled(enabled: boolean): Promise<SettingsResult<void>> {
    this.publishingEnabled = enabled;
    return { ok: true, value: undefined };
  }
}
