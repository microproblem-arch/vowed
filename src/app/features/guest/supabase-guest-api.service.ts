import { Injectable, Injector, inject } from '@angular/core';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { environment } from '../../../environments/environment';
import { EventLanguage, WeddingTheme } from '../../core/models/wedding-event.model';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';
import type { PhotoFilter } from './camera/camera-presets';
import type {
  GuestApi,
  GuestEvent,
  GuestIdentity,
  GuestPhotoPage,
  GuestProblem,
  GuestResult,
  PreparedPhoto,
} from './guest-api';
import { SEND_FILE } from './send-file';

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

/** Codes of the guest-media function. Other codes are temporary, so the upload may be tried again. */
const PHOTO_PROBLEM_BY_CODE: Readonly<Record<string, GuestProblem>> = {
  GUEST_SESSION_INVALID: 'session-ended',
  UPLOAD_PERIOD_ENDED: 'sharing-ended',
  UPLOADS_DISABLED: 'photos-closed',
  ALBUM_FULL: 'album-full',
  TOO_MANY_UPLOADS: 'too-many',
  NOT_IN_PACKAGE: 'photo-not-accepted',
  UNSUPPORTED_TYPE: 'photo-not-accepted',
  FILE_TOO_LARGE: 'photo-not-accepted',
  FILE_REJECTED: 'photo-not-accepted',
  MEDIA_ID_IN_USE: 'photo-not-accepted',
  INVALID_INPUT: 'photo-not-accepted',
};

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
  accepts_camera: boolean;
  accepts_gallery: boolean;
  photo_filters: PhotoFilter[];
}

interface SessionRow {
  event_slug: string;
  guest_name: string;
  wishes_sent: number;
  photos_shared: number;
}

interface UploadLink {
  path: string;
  token: string;
}

/** A missing link means that file already arrived. */
interface UploadReservation {
  status: 'reserved' | 'uploaded';
  original?: UploadLink | null;
  thumbnail?: UploadLink | null;
}

interface PhotoPageBody {
  media: { id: string; uploaded_at: string; original: string; thumbnail: string }[];
  has_more: boolean;
}

@Injectable({ providedIn: 'root' })
export class SupabaseGuestApi implements GuestApi {
  private readonly injector = inject(Injector);
  private readonly sendFile = inject(SEND_FILE);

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
      ? {
          ok: true,
          value: {
            name: session.guest_name,
            wishesSent: session.wishes_sent,
            photosShared: session.photos_shared,
          },
        }
      : { ok: false, problem: 'session-ended' };
  }

  join(slug: string, token: string, name: string): Promise<GuestResult> {
    return this.call('join_event', { event_slug: slug, guest_name: name, guest_token: token });
  }

  sendWish(token: string, wishId: string, message: string): Promise<GuestResult> {
    return this.call('send_wish', { guest_token: token, wish_id: wishId, wish_message: message });
  }

  async uploadPhoto(
    token: string,
    photo: PreparedPhoto,
    onProgress: (fraction: number) => void,
  ): Promise<GuestResult> {
    const reservation = await this.callMedia<UploadReservation>('reserve', token, {
      media_id: photo.id,
      source: photo.source,
      photo_filter: photo.filter,
      mime_type: photo.image.type,
      size_bytes: photo.image.size,
      thumbnail_size_bytes: photo.thumbnail.size,
    });
    if (!reservation.ok) {
      return reservation;
    }
    const { status, original, thumbnail } = reservation.value;
    if (status === 'uploaded') {
      return { ok: true, value: undefined };
    }
    const bothArrived =
      (!thumbnail || (await this.sendFile(uploadUrl(thumbnail), photo.thumbnail))) &&
      (!original || (await this.sendFile(uploadUrl(original), photo.image, onProgress)));
    return bothArrived
      ? this.callMedia('confirm', token, { media_id: photo.id })
      : { ok: false, problem: 'connection' };
  }

  async listPhotos(token: string, afterId?: string): Promise<GuestResult<GuestPhotoPage>> {
    const result = await this.callMedia<PhotoPageBody>('list', token, {
      before_media_id: afterId,
    });
    if (!result.ok) {
      return result;
    }
    const photos = result.value.media.map((row) => ({
      id: row.id,
      thumbnailUrl: storageUrl(row.thumbnail),
      imageUrl: storageUrl(row.original),
      sharedAt: new Date(row.uploaded_at),
    }));
    return { ok: true, value: { photos, hasMore: result.value.has_more } };
  }

  private async callMedia<T = void>(
    action: 'reserve' | 'confirm' | 'list',
    token: string,
    input: object,
  ): Promise<GuestResult<T>> {
    const client = this.injector.get(SUPABASE_CLIENT);
    const { data, error } = await client.functions.invoke<T>('guest-media', {
      body: { action, guest_token: token, ...input },
      timeout: REQUEST_TIMEOUT_MS,
    });
    if (!error) {
      return { ok: true, value: data as T };
    }
    const code = error instanceof FunctionsHttpError ? await readErrorCode(error.context) : '';
    return { ok: false, problem: PHOTO_PROBLEM_BY_CODE[code] ?? 'connection' };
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
    acceptsCamera: row.accepts_camera,
    acceptsGallery: row.accepts_gallery,
    photoFilters: row.photo_filters,
    isSample: false,
  };
}

function uploadUrl({ path, token }: UploadLink): string {
  return storageUrl(`/storage/v1/object/upload/sign/event-photo/${path}?token=${token}`);
}

/** The function returns paths, because it does not know the address browsers use. */
function storageUrl(path: string): string {
  return new URL(path, environment.supabase.url).href;
}

/** A gateway may answer instead of the function, so the body can be anything. */
async function readErrorCode(response: Response): Promise<string> {
  const body: { code?: string } | null = await response.json().catch(() => null);
  return body?.code ?? '';
}

/** Deadlines are Malaysian calendar dates. `en-CA` formats them as `YYYY-MM-DD`. */
function todayInMalaysia(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
}
