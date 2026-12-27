import { Injectable, inject } from '@angular/core';
import { todayInMalaysia } from '../../core/business-date';
import type { EventLanguage, WeddingTheme } from '../../core/models/wedding-event.model';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { EventStage } from '../events/event.service';
import type { PhotoFilter } from '../guest/camera/camera-presets';
import type { PackageFeature } from '../packages/package.service';

export const WISH_PAGE_SIZE = 30;

/** What the couple may change. The database refuses every other column. */
export interface EventSetup {
  brideName: string;
  groomName: string;
  /** `HH:MM`, or empty. */
  startTime: string;
  venueName: string;
  venueAddress: string;
  city: string;
  /** The title on the invitation. Empty for the standard one. */
  heading: string;
  welcomeMessage: string;
  theme: WeddingTheme | null;
  decoration: 'arch' | 'plain';
  language: EventLanguage;
  uploadsEnabled: boolean;
  wishesEnabled: boolean;
}

/** One of the signed-in couple's paid events. Dates are calendar dates in Malaysia. */
export interface CoupleEvent extends EventSetup {
  id: string;
  /** The last part of the invitation link. Null until the event is published. */
  slug: string | null;
  /** The name on the booking, such as Nikah or Sanding. */
  eventName: string;
  eventDate: string;
  stage: EventStage;
  packageName: string;
  features: readonly PackageFeature[];
  themes: readonly WeddingTheme[];
  photoFilters: readonly PhotoFilter[];
  uploadsEndOn: string;
  retentionEndsOn: string;
  /** Printed cards that come with the package. */
  printedInvitations: number;
}

export interface EventActivity {
  guests: number;
  photos: number;
  wishes: number;
}

export interface GuestWish {
  id: string;
  guestName: string;
  message: string;
  sentAt: string;
}

export interface GuestWishPage {
  wishes: readonly GuestWish[];
  hasMore: boolean;
}

export type CoupleEventError =
  | 'signed-out'
  | 'closed'
  | 'not-ready'
  | 'too-late'
  | 'publishing-paused'
  | 'invalid-input'
  | 'unavailable';

export type CoupleEventResult<T> = { ok: true; value: T } | { ok: false; error: CoupleEventError };

export const COUPLE_EVENT_ERROR_MESSAGES: Record<CoupleEventError, string> = {
  'signed-out': 'Your session has ended. Log in again to continue.',
  closed: 'This event can no longer be changed. Reload the page to see its status.',
  'not-ready': 'Some details are still missing. Complete them before you publish.',
  'too-late':
    'The time for guests to share has already ended, so this event cannot be published. Contact Dua Dara.',
  'publishing-paused':
    'Publishing is temporarily unavailable. You can still prepare your event details, theme and preview, and publish later. Contact Dua Dara if you have a question.',
  'invalid-input': 'Some details were not accepted. Check them and try again.',
  unavailable: 'No answer was received. Check your connection and try again.',
};

const COLUMN_OF: Record<keyof EventSetup, string> = {
  brideName: 'bride_name',
  groomName: 'groom_name',
  startTime: 'start_time',
  venueName: 'venue_name',
  venueAddress: 'venue_address',
  city: 'city',
  heading: 'heading',
  welcomeMessage: 'welcome_message',
  theme: 'theme',
  decoration: 'decoration',
  language: 'language',
  uploadsEnabled: 'uploads_enabled',
  wishesEnabled: 'wishes_enabled',
};

const EVENT_COLUMNS = `id, slug, event_name, event_date, status, package_name, features, themes,
  photo_filters, uploads_end_on, retention_ends_on, printed_invitations, ${Object.values(COLUMN_OF).join(', ')}`;

interface EventRow {
  id: string;
  slug: string | null;
  event_name: string;
  event_date: string;
  status: 'draft' | 'published' | 'completed' | 'cancelled';
  package_name: string;
  features: PackageFeature[];
  themes: WeddingTheme[];
  photo_filters: PhotoFilter[];
  uploads_end_on: string;
  retention_ends_on: string;
  printed_invitations: number;
  bride_name: string | null;
  groom_name: string | null;
  start_time: string | null;
  venue_name: string | null;
  venue_address: string | null;
  city: string | null;
  heading: string | null;
  welcome_message: string | null;
  theme: WeddingTheme | null;
  decoration: 'arch' | 'plain';
  language: EventLanguage;
  uploads_enabled: boolean;
  wishes_enabled: boolean;
}

interface WishRow {
  id: string;
  message: string;
  created_at: string;
  mst_guest: { name: string };
}

/**
 * The signed-in couple's own events, as documented in supabase/README.md. Row policies decide which events
 * they see and may change, and the database checks the theme against the package.
 */
@Injectable({ providedIn: 'root' })
export class CoupleEventService {
  private readonly client = inject(SUPABASE_CLIENT);

  /** The earliest wedding first. */
  async listEvents(): Promise<CoupleEventResult<CoupleEvent[]>> {
    const { data, error, status } = await this.client
      .from('mst_event')
      .select(EVENT_COLUMNS)
      .order('event_date')
      .order('id')
      .overrideTypes<EventRow[], { merge: false }>();
    return error
      ? { ok: false, error: errorKind(error, status) }
      : { ok: true, value: data.map(toCoupleEvent) };
  }

  /** Saves the given fields and returns the saved event. */
  async save(id: string, changes: Partial<EventSetup>): Promise<CoupleEventResult<CoupleEvent>> {
    const { data, error, status } = await this.client
      .from('mst_event')
      .update(toColumns(changes))
      .eq('id', id)
      .select(EVENT_COLUMNS)
      .maybeSingle()
      .overrideTypes<EventRow, { merge: false }>();
    if (error) {
      return { ok: false, error: errorKind(error, status) };
    }
    // The row policy skips an event that is cancelled or completed.
    return data ? { ok: true, value: toCoupleEvent(data) } : { ok: false, error: 'closed' };
  }

  /** Opens the event to guests and returns its link name. It cannot be undone, and is safe to repeat. */
  async publish(id: string): Promise<CoupleEventResult<string>> {
    const { data, error, status } = await this.client.rpc('publish_event', { target_event_id: id });
    return error
      ? { ok: false, error: errorKind(error, status) }
      : { ok: true, value: data as string };
  }

  async countActivity(id: string): Promise<CoupleEventResult<EventActivity>> {
    const count = (table: string) =>
      this.client.from(table).select('id', { count: 'exact', head: true }).eq('event_id', id);
    const [guests, photos, wishes] = await Promise.all([
      count('mst_guest'),
      count('trn_media').eq('kind', 'photo'),
      count('trn_wish'),
    ]);
    const failed = [guests, photos, wishes].find((answer) => answer.error);
    return failed?.error
      ? { ok: false, error: errorKind(failed.error, failed.status) }
      : {
          ok: true,
          value: { guests: guests.count!, photos: photos.count!, wishes: wishes.count! },
        };
  }

  /** Newest first, after the given wish. */
  async listWishes(id: string, after?: GuestWish): Promise<CoupleEventResult<GuestWishPage>> {
    let query = this.client
      .from('trn_wish')
      .select('id, message, created_at, mst_guest(name)')
      .eq('event_id', id)
      .order('created_at', { ascending: false })
      .order('id', { ascending: false })
      // One extra row shows whether another page exists.
      .limit(WISH_PAGE_SIZE + 1);
    if (after) {
      query = query.or(
        `created_at.lt."${after.sentAt}",and(created_at.eq."${after.sentAt}",id.lt.${after.id})`,
      );
    }
    const { data, error, status } = await query.overrideTypes<WishRow[], { merge: false }>();
    return error
      ? { ok: false, error: errorKind(error, status) }
      : {
          ok: true,
          value: {
            wishes: data.slice(0, WISH_PAGE_SIZE).map((row) => ({
              id: row.id,
              guestName: row.mst_guest.name,
              message: row.message,
              sentAt: row.created_at,
            })),
            hasMore: data.length > WISH_PAGE_SIZE,
          },
        };
  }
}

/** Empty text is stored as null, which the publishing rule treats as missing. */
function toColumns(changes: Partial<EventSetup>): Record<string, unknown> {
  return Object.fromEntries(
    Object.entries(changes).map(([field, value]) => [
      COLUMN_OF[field as keyof EventSetup],
      typeof value === 'string' ? value.trim() || null : value,
    ]),
  );
}

function toCoupleEvent(row: EventRow): CoupleEvent {
  return {
    id: row.id,
    slug: row.slug,
    eventName: row.event_name,
    eventDate: row.event_date,
    stage: stageOf(row),
    packageName: row.package_name,
    features: row.features,
    themes: row.themes,
    photoFilters: row.photo_filters,
    uploadsEndOn: row.uploads_end_on,
    retentionEndsOn: row.retention_ends_on,
    printedInvitations: row.printed_invitations,
    brideName: row.bride_name ?? '',
    groomName: row.groom_name ?? '',
    startTime: row.start_time?.slice(0, 5) ?? '',
    venueName: row.venue_name ?? '',
    venueAddress: row.venue_address ?? '',
    city: row.city ?? '',
    heading: row.heading ?? '',
    welcomeMessage: row.welcome_message ?? '',
    theme: row.theme,
    decoration: row.decoration,
    language: row.language,
    uploadsEnabled: row.uploads_enabled,
    wishesEnabled: row.wishes_enabled,
  };
}

/** The same rule as the Admin's `vw_event`: the retention deadline ends an event. */
function stageOf(row: EventRow): EventStage {
  if (row.status === 'cancelled') {
    return 'cancelled';
  }
  return row.status === 'completed' || row.retention_ends_on < todayInMalaysia()
    ? 'ended'
    : row.status;
}

const KIND_BY_DETAIL: Record<string, CoupleEventError> = {
  EVENT_NOT_FOUND: 'closed',
  EVENT_CANCELLED: 'closed',
  EVENT_NOT_READY: 'not-ready',
  UPLOAD_PERIOD_ENDED: 'too-late',
  PUBLISHING_PAUSED: 'publishing-paused',
};

function errorKind(error: { details: string }, status: number): CoupleEventError {
  switch (status) {
    case 400:
      return 'invalid-input';
    case 401:
      return 'signed-out';
    default:
      return KIND_BY_DETAIL[error.details] ?? 'unavailable';
  }
}
