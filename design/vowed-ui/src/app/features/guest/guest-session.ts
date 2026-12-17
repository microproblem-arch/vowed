import { Injectable, computed, signal } from '@angular/core';
import { SAMPLE_COUPLE } from '../../shared/data/sample-data';

/**
 * Guest-side state for one event, held in signals.
 * SAMPLE: replace the initial values with data loaded from Supabase by event slug/QR token.
 * Guests have no account: identify them with an anonymous session + the name they type.
 * A guest may only ever see their OWN photos.
 */
@Injectable({ providedIn: 'root' })
export class GuestSession {
  // Event context (from the event's package; fixed once the event is published)
  readonly bride = signal(SAMPLE_COUPLE.bride);
  readonly groom = signal(SAMPLE_COUPLE.groom);
  readonly date = signal(SAMPLE_COUPLE.date);
  readonly place = signal(SAMPLE_COUPLE.place);
  readonly photosPerGuest = signal(20);
  /** True when the event has reached the capacity included in its package. */
  readonly uploadsClosed = signal(false);

  // This guest
  readonly guestName = signal<string | null>(null);
  readonly photosUsed = signal(2);

  /** Files picked from the phone gallery, waiting for selection on the gallery screen. */
  readonly pickedFiles = signal<File[]>([]);
  /** Photos ready to upload (captured or selected). */
  readonly queue = signal<Blob[]>([]);

  readonly photosLeft = computed(() => Math.max(0, this.photosPerGuest() - this.photosUsed()));
  readonly coupleNames = computed(() => `${this.bride()} & ${this.groom()}`);
  readonly canUpload = computed(() => !this.uploadsClosed() && this.photosLeft() > 0);

  /** Where the camera / upload buttons should go right now. */
  readonly blockedRoute = computed<string | null>(() =>
    this.uploadsClosed() ? 'uploads-closed' : this.photosLeft() === 0 ? 'limit-reached' : null,
  );

  setName(name: string): void {
    this.guestName.set(name.trim());
  }

  enqueue(blobs: Blob[]): void {
    const room = this.photosLeft() - this.queue().length;
    this.queue.update((q) => [...q, ...blobs.slice(0, Math.max(0, room))]);
  }

  /** Call after each successful upload. */
  markUploaded(count = 1): void {
    this.photosUsed.update((n) => n + count);
  }

  clearQueue(): void {
    this.queue.set([]);
  }
}
