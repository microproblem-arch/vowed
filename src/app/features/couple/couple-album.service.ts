import { Injectable, inject } from '@angular/core';
import { SUPABASE_CLIENT } from '../../core/supabase/supabase-client';

const ALBUM_PAGE_SIZE = 24;
const PHOTO_PAGE_SIZE = 30;
const LINK_SECONDS = 60 * 60;

export interface AlbumEvent {
  readonly id: string;
  readonly name: string;
}

/** One guest's shared media. Guests may share a name, so the ID identifies the album. */
export interface GuestAlbum {
  readonly guestId: string;
  readonly guestName: string;
  readonly photoCount: number;
  readonly videoCount: number;
  /** Up to three thumbnails. */
  readonly previewUrls: readonly string[];
}

export interface GuestAlbumPage {
  readonly albums: readonly GuestAlbum[];
  readonly total: number;
}

export interface AlbumPhoto {
  readonly id: string;
  readonly thumbnailUrl: string;
  readonly imageUrl: string;
  readonly sharedAt: string;
}

export interface AlbumPhotoPage {
  readonly photos: readonly AlbumPhoto[];
  readonly hasMore: boolean;
}

interface AlbumRow {
  guest_id: string;
  guest_name: string;
  photo_count: number;
  video_count: number;
  preview_folders: string[];
  total_albums: number;
}

/**
 * Reads the signed-in couple's guest albums. Row policies decide what they may see.
 * Every method returns null when the data could not be loaded. File links work for an hour.
 */
@Injectable({ providedIn: 'root' })
export class CoupleAlbumService {
  private readonly client = inject(SUPABASE_CLIENT);

  /** Published events, the latest wedding first. Only they can have guests. */
  async listEvents(): Promise<readonly AlbumEvent[] | null> {
    const { data, error } = await this.client
      .from('mst_event')
      .select('id, event_name, bride_name, groom_name')
      .not('published_at', 'is', null)
      .order('event_date', { ascending: false });
    return error
      ? null
      : data.map((row) => ({
          id: row.id,
          name: `${row.event_name} · ${row.bride_name} & ${row.groom_name}`,
        }));
  }

  async listAlbums(eventId: string, offset: number): Promise<GuestAlbumPage | null> {
    const { data, error } = await this.client.rpc('list_guest_albums', {
      target_event_id: eventId,
      page_limit: ALBUM_PAGE_SIZE,
      page_offset: offset,
    });
    if (error) {
      return null;
    }
    const rows = data as AlbumRow[];
    const links = await this.signLinks(
      rows.flatMap((row) => row.preview_folders.map((folder) => `${folder}/thumbnail`)),
    );
    if (!links) {
      return null;
    }
    const albums = rows.map((row) => ({
      guestId: row.guest_id,
      guestName: row.guest_name,
      photoCount: row.photo_count,
      videoCount: row.video_count,
      previewUrls: row.preview_folders.map((folder) => links.get(`${folder}/thumbnail`) ?? ''),
    }));
    return { albums, total: rows[0]?.total_albums ?? 0 };
  }

  async getGuestName(guestId: string): Promise<string | null> {
    const { data } = await this.client
      .from('mst_guest')
      .select('name')
      .eq('id', guestId)
      .maybeSingle();
    return data?.name ?? null;
  }

  /** One guest's photos, newest first, after the given photo. */
  async listPhotos(
    eventId: string,
    guestId: string,
    after?: AlbumPhoto,
  ): Promise<AlbumPhotoPage | null> {
    let query = this.client
      .from('trn_media')
      .select('id, storage_folder, uploaded_at')
      .eq('event_id', eventId)
      .eq('guest_id', guestId)
      .eq('kind', 'photo')
      .order('uploaded_at', { ascending: false })
      .order('id', { ascending: false })
      // One extra row shows whether another page exists.
      .limit(PHOTO_PAGE_SIZE + 1);
    if (after) {
      query = query.or(
        `uploaded_at.lt."${after.sharedAt}",and(uploaded_at.eq."${after.sharedAt}",id.lt.${after.id})`,
      );
    }
    const { data, error } = await query;
    if (error) {
      return null;
    }
    const rows = data.slice(0, PHOTO_PAGE_SIZE);
    const links = await this.signLinks(
      rows.flatMap((row) => [`${row.storage_folder}/thumbnail`, `${row.storage_folder}/original`]),
    );
    if (!links) {
      return null;
    }
    const photos = rows.map((row) => ({
      id: row.id,
      thumbnailUrl: links.get(`${row.storage_folder}/thumbnail`) ?? '',
      imageUrl: links.get(`${row.storage_folder}/original`) ?? '',
      sharedAt: row.uploaded_at,
    }));
    return { photos, hasMore: data.length > PHOTO_PAGE_SIZE };
  }

  private async signLinks(paths: string[]): Promise<Map<string, string> | null> {
    if (!paths.length) {
      return new Map();
    }
    const { data, error } = await this.client.storage
      .from('event-photo')
      .createSignedUrls(paths, LINK_SECONDS);
    return error ? null : new Map(data.map((link) => [link.path ?? '', link.signedUrl ?? '']));
  }
}
