import type { CoupleEvent } from './couple-event.service';

export interface SetupStep {
  label: string;
  done: boolean;
  /** The Couple page where it is done. */
  page: 'event' | 'invitation';
}

/** What publishing needs. It mirrors publish_event, which decides. */
export function detailSteps(event: CoupleEvent): SetupStep[] {
  return [
    {
      label: 'Add the names of the couple',
      done: !!event.brideName && !!event.groomName,
      page: 'event',
    },
    {
      label: 'Add the time and venue',
      done: !!event.startTime && !!event.venueName,
      page: 'event',
    },
    { label: 'Choose a theme', done: !!event.theme, page: 'invitation' },
    { label: 'Write a welcome message', done: !!event.welcomeMessage, page: 'invitation' },
  ];
}

export function setupSteps(event: CoupleEvent): SetupStep[] {
  return [
    ...detailSteps(event),
    { label: 'Publish the invitation', done: !!event.slug, page: 'invitation' },
  ];
}

/** The couple's names, or the name on the booking until they are complete. */
export function eventTitle(event: CoupleEvent): string {
  return event.brideName && event.groomName
    ? `${event.brideName} & ${event.groomName}`
    : event.eventName;
}

export function isEditable(event: CoupleEvent): boolean {
  return event.stage === 'draft' || event.stage === 'published';
}

/** Forms hold plain values, so their text form shows whether anything changed. */
export function sameValues(first: object, second: object): boolean {
  return JSON.stringify(first) === JSON.stringify(second);
}
