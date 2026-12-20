import { Injectable } from '@angular/core';
import type {
  AlbumEvent,
  AlbumPhotoPage,
  CoupleAlbumService,
  GuestAlbumPage,
} from '../../features/couple/couple-album.service';
import { SAMPLE_GUEST_PHOTOS } from '../../features/couple/couple-sample';

/** The public members of CoupleAlbumService, so the demo stand-in must keep the same contract. */
type CoupleAlbumApi = { [K in keyof CoupleAlbumService]: CoupleAlbumService[K] };

/** SAMPLE guest albums for the client demo. Sample guests have unique names, used here as IDs. */
@Injectable()
export class DemoCoupleAlbumService implements CoupleAlbumApi {
  async listEvents(): Promise<readonly AlbumEvent[]> {
    return [{ id: 'sample', name: 'Sample event' }];
  }

  async listAlbums(): Promise<GuestAlbumPage> {
    const names = [...new Set(SAMPLE_GUEST_PHOTOS.map((photo) => photo.guestName))].sort();
    const albums = names.map((guestName) => {
      const photos = photosOf(guestName);
      return {
        guestId: guestName,
        guestName,
        photoCount: photos.length,
        videoCount: 0,
        previewUrls: photos.slice(0, 3).map((photo) => photo.src),
      };
    });
    return { albums, total: albums.length };
  }

  async getGuestName(guestId: string): Promise<string | null> {
    return photosOf(guestId).length ? guestId : null;
  }

  async listPhotos(_eventId: string, guestId: string): Promise<AlbumPhotoPage> {
    const photos = photosOf(guestId).map((photo, index) => ({
      id: String(index),
      thumbnailUrl: photo.src,
      imageUrl: photo.src,
      sharedAt: new Date().toISOString(),
    }));
    return { photos, hasMore: false };
  }
}

function photosOf(guestName: string) {
  return SAMPLE_GUEST_PHOTOS.filter((photo) => photo.guestName === guestName);
}
