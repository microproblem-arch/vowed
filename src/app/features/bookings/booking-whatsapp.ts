import { formatDate } from '@angular/common';
import { formatRm } from '../../core/models/booking.model';
import { whatsappUrl } from '../../core/phone';
import type { BookingRequest } from './booking.service';

interface BookingSummary {
  reference: string;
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
  { reference, eventName, eventDate, venueName, totalSen }: BookingSummary,
  changes: readonly string[] = [],
): string {
  const lines = [
    greeting,
    `Booking: ${reference}`,
    `Event: ${eventName}`,
    `Date: ${formatDate(eventDate, 'd MMMM y', 'en-US')}`,
    `Venue: ${venueName}`,
  ];
  if (changes.length > 0) {
    lines.push(...changes);
  } else if (totalSen !== null) {
    lines.push(`Total: ${formatRm(totalSen)}`);
  }
  return whatsappUrl(digits, lines.join('\n'));
}

/** What a customer needs to know after an Admin changed the package or add-ons. */
export function bookingChangeLines(booking: BookingRequest): string[] {
  const { agreedPackage, addons, totalSen, approvedTotalSen, status } = booking;
  const isOpen = status === 'submitted' || status === 'approved';
  if (!isOpen || !booking.customerUpdateNeeded || !agreedPackage || totalSen === null) {
    return [];
  }
  const { priceSen, contents } = agreedPackage;
  const lines = [
    'We changed your booking. It now has:',
    `- ${contents.name} package: ${formatRm(priceSen)}`,
    ...addons.map(({ quantity, name, totalSen: lineSen }) => {
      const item = quantity > 1 ? `${quantity} × ${name}` : name;
      return `- ${item}: ${formatRm(lineSen)}`;
    }),
  ];
  if (approvedTotalSen === null || approvedTotalSen === totalSen) {
    lines.push(`Total: ${formatRm(totalSen)}`);
  } else {
    lines.push(`Earlier total: ${formatRm(approvedTotalSen)}`, `New total: ${formatRm(totalSen)}`);
  }
  if (status === 'submitted') {
    lines.push('Please wait for our approval before paying.');
  }
  return lines;
}
