import { Injectable, computed, inject, signal } from '@angular/core';
import type { PhotoFilter } from './camera/camera-presets';
import type { FrameDetails } from './camera/photo-frame';
import type { GuestProblem, PhotoSource, PreparedPhoto } from './guest-api';
import { GuestSessionService } from './guest-session.service';
import { PhotoProcessor, UnreadablePhotoError } from './photo-processor.service';

export interface NewPhoto {
  readonly file: Blob;
  readonly source: PhotoSource;
  readonly filter: PhotoFilter;
  /** Set for camera photos, which are saved with the frame of their style. */
  readonly frame?: FrameDetails;
}

export interface PhotoUpload {
  /** Also the photo's ID in the backend, so trying again never stores it twice. */
  readonly id: string;
  readonly eventSlug: string;
  readonly state: 'waiting' | 'preparing' | 'uploading' | 'done' | 'failed';
  readonly percent: number;
  /** Set when the upload failed. */
  readonly problem?: GuestProblem;
}

/** Pauses before trying again after a connection problem. After the last one the guest decides. */
const RETRY_DELAYS_MS = [2_000, 5_000, 15_000];

/** Trying again cannot help with these. */
const FINAL_PROBLEMS: readonly GuestProblem[] = ['photo-unreadable', 'photo-not-accepted'];

export function canRetry({ problem }: PhotoUpload): boolean {
  return !!problem && !FINAL_PROBLEMS.includes(problem);
}

/**
 * Prepares and sends photos one at a time, so a phone holds one full-size photo in memory.
 * It keeps working while the guest visits other pages, but not after the page is closed.
 */
@Injectable({ providedIn: 'root' })
export class PhotoUploadService {
  private readonly session = inject(GuestSessionService);
  private readonly processor = inject(PhotoProcessor);

  private readonly uploads = signal<readonly PhotoUpload[]>([]);
  private readonly originals = new Map<string, NewPhoto>();
  /** Kept between tries, because a reservation is for files of an exact size. */
  private readonly prepared = new Map<string, PreparedPhoto>();
  private isRunning = false;

  /** Photos added to the open event since the page loaded. */
  readonly current = computed(() =>
    this.uploads().filter((upload) => upload.eventSlug === this.session.event()?.slug),
  );
  readonly unfinishedCount = computed(
    () => this.current().filter((upload) => upload.state !== 'done').length,
  );

  constructor() {
    // The service lives as long as the page, so this listener is never removed.
    addEventListener('online', () => this.retryWhere((upload) => upload.problem === 'connection'));
  }

  /** Queues photos for the open event. Photos that already arrived leave the list. */
  add(photos: readonly NewPhoto[]): void {
    const eventSlug = this.session.event()?.slug;
    if (!eventSlug) {
      return;
    }
    const added = photos.map((photo): PhotoUpload => {
      const id = crypto.randomUUID();
      this.originals.set(id, photo);
      return { id, eventSlug, state: 'waiting', percent: 0 };
    });
    this.uploads.update((uploads) => [
      ...uploads.filter((upload) => upload.state !== 'done'),
      ...added,
    ]);
    void this.run();
  }

  retry(id: string): void {
    this.retryWhere((upload) => upload.id === id);
  }

  private retryWhere(matches: (upload: PhotoUpload) => boolean): void {
    this.uploads()
      .filter((upload) => canRetry(upload) && matches(upload))
      .forEach(({ id }) => this.patch(id, { state: 'waiting', percent: 0, problem: undefined }));
    void this.run();
  }

  private async run(): Promise<void> {
    if (this.isRunning) {
      return;
    }
    this.isRunning = true;
    addEventListener('beforeunload', warnBeforeLeaving);
    let next: PhotoUpload | undefined;
    while ((next = this.uploads().find((upload) => upload.state === 'waiting'))) {
      const problem = await this.upload(next);
      if (problem) {
        this.patch(next.id, { state: 'failed', problem });
      } else {
        this.patch(next.id, { state: 'done', percent: 100 });
        this.originals.delete(next.id);
        this.prepared.delete(next.id);
      }
    }
    removeEventListener('beforeunload', warnBeforeLeaving);
    this.isRunning = false;
  }

  /** Returns why the photo did not arrive, or undefined when it did. */
  private async upload({ id, eventSlug }: PhotoUpload): Promise<GuestProblem | undefined> {
    this.patch(id, { state: 'preparing' });
    const photo = await this.prepare(id);
    if (!photo) {
      return 'photo-unreadable';
    }

    for (let attempt = 0; ; attempt++) {
      await untilOnline();
      this.patch(id, { state: 'uploading', percent: 0 });
      const result = await this.session.uploadPhoto(eventSlug, photo, (fraction) =>
        this.patch(id, { percent: Math.round(fraction * 100) }),
      );
      if (result.ok) {
        return undefined;
      }
      if (result.problem !== 'connection' || attempt === RETRY_DELAYS_MS.length) {
        return result.problem;
      }
      await new Promise((resolve) => setTimeout(resolve, RETRY_DELAYS_MS[attempt]));
    }
  }

  private async prepare(id: string): Promise<PreparedPhoto | undefined> {
    const ready = this.prepared.get(id);
    if (ready) {
      return ready;
    }
    const { file, source, filter, frame } = this.originals.get(id)!;
    try {
      const files = await this.processor.process(file, filter, frame);
      const photo = { id, source, filter, ...files };
      this.prepared.set(id, photo);
      return photo;
    } catch (error) {
      if (!(error instanceof UnreadablePhotoError)) {
        console.error('Preparing a photo failed.', error);
      }
      return undefined;
    }
  }

  private patch(id: string, change: Partial<PhotoUpload>): void {
    this.uploads.update((uploads) =>
      uploads.map((upload) => (upload.id === id ? { ...upload, ...change } : upload)),
    );
  }
}

function untilOnline(): Promise<void> {
  if (navigator.onLine) {
    return Promise.resolve();
  }
  return new Promise((resolve) => addEventListener('online', () => resolve(), { once: true }));
}

/** Makes the browser ask before it closes the page. The browser chooses the words. */
function warnBeforeLeaving(event: BeforeUnloadEvent): void {
  event.preventDefault();
}
