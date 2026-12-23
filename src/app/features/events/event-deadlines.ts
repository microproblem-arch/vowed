import { addDays } from '../../core/business-date';
import type { AdminEvent } from './event.service';

export interface Deadlines {
  uploadsEndOn: string;
  retentionEndsOn: string;
}

// These previews mirror update_event_date and extend_event. The database decides.

/** A published event keeps later deadlines, unless the Admin allows shorter ones. */
export function deadlinesAfterMove(
  event: AdminEvent,
  eventDate: string,
  allowShorter: boolean,
): Deadlines {
  const uploadsEndOn = addDays(eventDate, event.uploadDays);
  const retentionEndsOn = addDays(eventDate, event.retentionDays);
  return event.stage === 'published' && !allowShorter
    ? {
        uploadsEndOn: later(uploadsEndOn, event.uploadsEndOn),
        retentionEndsOn: later(retentionEndsOn, event.retentionEndsOn),
      }
    : { uploadsEndOn, retentionEndsOn };
}

export function deadlinesAfterExtension(
  event: AdminEvent,
  uploadDays: number,
  retentionDays: number,
): Deadlines {
  return {
    uploadsEndOn: later(addDays(event.eventDate, uploadDays), event.keptUploadsEndOn),
    retentionEndsOn: later(addDays(event.eventDate, retentionDays), event.keptRetentionEndsOn),
  };
}

/** ISO dates sort like text. */
function later(date: string, kept: string | null): string {
  return kept !== null && kept > date ? kept : date;
}
