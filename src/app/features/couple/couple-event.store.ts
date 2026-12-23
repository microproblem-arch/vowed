import { Injectable, computed, inject, signal } from '@angular/core';
import {
  CoupleEventService,
  type CoupleEvent,
  type CoupleEventError,
} from './couple-event.service';

const STORAGE_KEY = 'vowed.couple-event';

/**
 * The couple's events and the one that the event pages show. The portal layout provides it, so signing in as
 * someone else starts again.
 */
@Injectable()
export class CoupleEventStore {
  private readonly service = inject(CoupleEventService);
  private readonly loaded = signal<readonly CoupleEvent[] | null>(null);
  private readonly chosenId = signal(readChoice());

  readonly events = computed(() => this.loaded() ?? []);
  readonly error = signal<CoupleEventError | null>(null);
  readonly loading = computed(() => !this.loaded() && !this.error());
  readonly selected = computed<CoupleEvent | null>(
    () =>
      this.events().find((event) => event.id === this.chosenId()) ?? defaultEvent(this.events()),
  );

  constructor() {
    void this.load();
  }

  /** Events that are already on screen stay there while newer ones load. */
  async load(): Promise<void> {
    this.error.set(null);
    const result = await this.service.listEvents();
    if (result.ok) {
      this.loaded.set(result.value);
    } else if (!this.loaded()) {
      this.error.set(result.error);
    }
  }

  choose(id: string): void {
    this.chosenId.set(id);
    storeChoice(id);
  }

  /** Shows a saved event everywhere. */
  replace(saved: CoupleEvent): void {
    this.loaded.set(this.events().map((event) => (event.id === saved.id ? saved : event)));
  }
}

/** The next event that is still running, or the latest one. */
function defaultEvent(events: readonly CoupleEvent[]): CoupleEvent | null {
  const running = events.find(({ stage }) => stage === 'draft' || stage === 'published');
  return running ?? events.at(-1) ?? null;
}

function readChoice(): string | null {
  try {
    return sessionStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function storeChoice(id: string): void {
  try {
    sessionStorage.setItem(STORAGE_KEY, id);
  } catch {
    // Without storage the choice lasts until the page is reloaded.
  }
}
