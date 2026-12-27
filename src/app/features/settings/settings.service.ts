import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';

export type SettingsErrorKind = 'signed-out' | 'forbidden' | 'unavailable';
export type SettingsResult<T> = { ok: true; value: T } | { ok: false; error: SettingsErrorKind };

/** The business settings documented in supabase/README.md. Only an Admin can change them. */
@Injectable({ providedIn: 'root' })
export class SettingsService {
  private readonly client = inject(SUPABASE_CLIENT);

  /** Digits with the country code. Null until an Admin enters it. Everyone may read it. */
  async getWhatsappNumber(): Promise<SettingsResult<string | null>> {
    const { data, error, status } = await this.client.rpc('get_whatsapp_number');
    return error ? { ok: false, error: errorKind(status) } : { ok: true, value: data };
  }

  saveWhatsappNumber(digits: string): Promise<SettingsResult<void>> {
    return this.save({ whatsapp_number: digits });
  }

  /** Whether couples can publish invitations. Every signed-in user may read it, and publish_event decides. */
  async isPublishingEnabled(): Promise<SettingsResult<boolean>> {
    const { data, error, status } = await this.client.rpc('is_publishing_enabled');
    return error ? { ok: false, error: errorKind(status) } : { ok: true, value: data };
  }

  savePublishingEnabled(enabled: boolean): Promise<SettingsResult<void>> {
    return this.save({ publishing_enabled: enabled });
  }

  private async save(
    changes: { whatsapp_number: string } | { publishing_enabled: boolean },
  ): Promise<SettingsResult<void>> {
    const { data, error, status } = await this.client
      .from('cfg_business_setting')
      .update(changes)
      .eq('id', true)
      .select('id');
    if (error) {
      return { ok: false, error: errorKind(status) };
    }
    // The row policy hides the row from everyone else, which is not an error to PostgREST.
    return data.length === 1 ? { ok: true, value: undefined } : { ok: false, error: 'forbidden' };
  }
}

function errorKind(status: number): SettingsErrorKind {
  return status === 401 ? 'signed-out' : status === 403 ? 'forbidden' : 'unavailable';
}
