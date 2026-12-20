import { Injectable, Injector, inject } from '@angular/core';
import { EventLanguage, WeddingTheme } from '../../core/models/wedding-event.model';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { GuestApi, GuestEvent, GuestIdentity, GuestProblem, GuestResult } from './guest-api';

/** A wedding hall's signal can stall a request, so guests get a retry instead of an endless wait. */
const REQUEST_TIMEOUT_MS = 15_000;

const PROBLEM_BY_CODE: Readonly<Record<string, GuestProblem>> = {
  EVENT_NOT_FOUND: 'event-unavailable',
  GUEST_SESSION_INVALID: 'session-ended',
  UPLOAD_PERIOD_ENDED: 'sharing-ended',
  WISHES_DISABLED: 'wishes-closed',
  NOT_IN_PACKAGE: 'wishes-closed',
  TOO_MANY_JOINS: 'too-many',
  TOO_MANY_WISHES: 'too-many',
};
const INVALID_INPUT = '22023';

interface InvitationRow {
  event_date: string;
  start_time: string;
  venue_name: string;
  venue_address: string | null;
  city: string | null;
  bride_name: string;
  groom_name: string;
  heading: string | null;
  welcome_message: string;
  theme: WeddingTheme;
  language: EventLanguage;
  contributions_end_on: string;
  accepts_wishes: boolean;
}

interface SessionRow {
  event_slug: string;
  guest_name: string;
  wishes_sent: number;
}

@Injectable({ providedIn: 'root' })
export class SupabaseGuestApi implements GuestApi {
  private readonly injector = inject(Injector);

  async getInvitation(slug: string): Promise<GuestResult<GuestEvent>> {
    const result = await this.call<InvitationRow[]>('get_invitation', { event_slug: slug });
    return result.ok ? { ok: true, value: toGuestEvent(slug, result.value[0]) } : result;
  }

  async getIdentity(slug: string, token: string): Promise<GuestResult<GuestIdentity>> {
    const result = await this.call<SessionRow[]>('get_guest_session', { guest_token: token });
    if (!result.ok) {
      return result;
    }
    const [session] = result.value;
    return session.event_slug === slug
      ? { ok: true, value: { name: session.guest_name, wishesSent: session.wishes_sent } }
      : { ok: false, problem: 'session-ended' };
  }

  join(slug: string, token: string, name: string): Promise<GuestResult> {
    return this.call('join_event', { event_slug: slug, guest_name: name, guest_token: token });
  }

  sendWish(token: string, wishId: string, message: string): Promise<GuestResult> {
    return this.call('send_wish', { guest_token: token, wish_id: wishId, wish_message: message });
  }

  private async call<T = void>(
    name: string,
    parameters: Record<string, string>,
  ): Promise<GuestResult<T>> {
    // Looked up on use, so sample events also open in a build without a backend.
    const client = this.injector.get(SUPABASE_CLIENT);
    const { data, error } = await client
      .rpc(name, parameters)
      .abortSignal(AbortSignal.timeout(REQUEST_TIMEOUT_MS));
    if (!error) {
      return { ok: true, value: data as T };
    }
    const problem = error.code === INVALID_INPUT ? 'invalid-input' : PROBLEM_BY_CODE[error.details];
    return { ok: false, problem: problem ?? 'connection' };
  }
}

function toGuestEvent(slug: string, row: InvitationRow): GuestEvent {
  return {
    slug,
    bride: row.bride_name,
    groom: row.groom_name,
    date: row.event_date,
    startTime: row.start_time.slice(0, 5),
    venueName: row.venue_name,
    venueAddress: row.venue_address ?? '',
    city: row.city ?? '',
    heading: row.heading ?? '',
    welcomeMessage: row.welcome_message,
    language: row.language,
    theme: row.theme,
    sharingEnded: row.contributions_end_on < todayInMalaysia(),
    acceptsWishes: row.accepts_wishes,
    isSample: false,
  };
}

/** Deadlines are Malaysian calendar dates. `en-CA` formats them as `YYYY-MM-DD`. */
function todayInMalaysia(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
}
