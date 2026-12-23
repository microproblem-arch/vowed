/** Invitation colour themes. They colour a couple's invitation only, not the Vowed brand. */
export type WeddingTheme = 'glasshouse' | 'rose' | 'ivory';

export const WEDDING_THEME_NAMES: Record<WeddingTheme, string> = {
  glasshouse: 'Glasshouse',
  rose: 'Rose',
  ivory: 'Ivory',
};

/** The language a couple chooses for their event. Guests can still switch for themselves. */
export type EventLanguage = 'ms' | 'en';

export interface WeddingEvent {
  readonly id: string;
  readonly slug: string;
  readonly bride: string;
  readonly groom: string;
  /** Calendar date of the wedding as `YYYY-MM-DD`, with no time zone. */
  readonly date: string;
  readonly startTime: string;
  readonly venueName: string;
  readonly venueAddress: string;
  readonly city: string;
  readonly welcomeMessage: string;
  readonly guestPhotoLimit: number;
  /** True when the event has reached the photo capacity included in its package. */
  readonly uploadsClosed: boolean;
  readonly language: EventLanguage;
  readonly theme: WeddingTheme;
  readonly status: 'published' | 'draft';
}

export function coupleNames(event: Pick<WeddingEvent, 'bride' | 'groom'>): string {
  return `${event.bride} & ${event.groom}`;
}

/** Reads a `YYYY-MM-DD` event date as a local calendar date, so it never shifts by a day. */
export function eventDate(event: Pick<WeddingEvent, 'date'>): Date {
  const [year, month, day] = event.date.split('-').map(Number);
  return new Date(year, month - 1, day);
}
