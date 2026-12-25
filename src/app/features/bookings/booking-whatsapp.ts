import { formatDate } from '@angular/common';
import { formatRm } from '../../core/models/booking.model';
import { whatsappUrl } from '../../core/phone';

interface BookingSummary {
  eventName: string;
  eventDate: string;
  venueName: string;
  totalSen: number | null;
}

/**
 * Opens a chat with the main details of a saved booking filled in. The sender can change the text, so an
 * Admin approves and confirms from the booking itself, never from the message.
 */
export function bookingWhatsappUrl(
  digits: string,
  greeting: string,
  { eventName, eventDate, venueName, totalSen }: BookingSummary,
): string {
  const lines = [
    greeting,
    `Event: ${eventName}`,
    `Date: ${formatDate(eventDate, 'd MMMM y', 'en-US')}`,
    `Venue: ${venueName}`,
  ];
  if (totalSen !== null) {
    lines.push(`Total: ${formatRm(totalSen)}`);
  }
  return whatsappUrl(digits, lines.join('\n'));
}
