import { addDays } from '../../core/business-date';
import { formatRm } from '../../core/models/booking.model';
import { toPhoneDigits } from '../../core/phone';
import { priceProblem, toSen } from '../packages/package-validation';
import type { BookingDetails, Payment, WeddingDetails } from './booking.service';

/** The form's values. A cleared number field is null, and the phone is as it was typed. */
export type DetailsDraft = Omit<BookingDetails, 'expectedAttendance'> & {
  expectedAttendance: number | null;
};

export const EMPTY_DETAILS: DetailsDraft = {
  eventName: '',
  eventDate: '',
  venueName: '',
  expectedAttendance: null,
  contactPhone: '',
};

export interface PaymentDraft {
  amountRm: number | null;
  reference: string;
  paidOn: string;
  replacedEventId: string | null;
  verified: boolean;
}

export type Problems<T> = Partial<Record<keyof T, string>>;

const EVENT_NAME_MAX_LENGTH = 60;
const VENUE_NAME_MAX_LENGTH = 120;
const REFERENCE_MAX_LENGTH = 120;

// These rules mirror the database, so Admins see problems before saving. The database enforces them.

/** `savedDate` may stay as it is, also when it has passed. */
export function detailsProblems(
  draft: DetailsDraft,
  today: string,
  savedDate?: string,
): Problems<DetailsDraft> {
  const problems: Problems<DetailsDraft> = {};
  const nameProblem = textProblem(draft.eventName, EVENT_NAME_MAX_LENGTH, 'Enter an event name.');
  const venueProblem = textProblem(draft.venueName, VENUE_NAME_MAX_LENGTH, 'Enter the venue.');
  if (nameProblem) {
    problems.eventName = nameProblem;
  }
  if (venueProblem) {
    problems.venueName = venueProblem;
  }
  if (!draft.eventDate) {
    problems.eventDate = 'Choose the wedding date.';
  } else if (draft.eventDate < today && draft.eventDate !== savedDate) {
    problems.eventDate = 'Choose today or a later date.';
  }
  if (!Number.isInteger(draft.expectedAttendance) || draft.expectedAttendance! < 1) {
    problems.expectedAttendance = 'Enter a whole number of guests, 1 or more.';
  }
  return problems;
}

/** Call only with a draft that has no problems. */
export function toDetails(draft: DetailsDraft): WeddingDetails {
  return {
    eventName: draft.eventName.trim(),
    eventDate: draft.eventDate,
    venueName: draft.venueName.trim(),
    expectedAttendance: draft.expectedAttendance!,
  };
}

/** A booking also needs a phone number, because Dua Dara sends the payment instructions there. */
export function bookingDetailsProblems(
  draft: DetailsDraft,
  today: string,
  savedDate?: string,
): Problems<DetailsDraft> {
  const problems = detailsProblems(draft, today, savedDate);
  if (!toPhoneDigits(draft.contactPhone)) {
    problems.contactPhone = 'Enter a valid phone number.';
  }
  return problems;
}

/** Call only with a draft that has no problems. */
export function toBookingDetails(draft: DetailsDraft): BookingDetails {
  return { ...toDetails(draft), contactPhone: toPhoneDigits(draft.contactPhone)! };
}

/** `totalSen` is the booking's total, which must be paid in full. An upgrade has no agreed amount. */
export function paymentProblems(
  draft: PaymentDraft,
  today: string,
  totalSen?: number,
): Problems<PaymentDraft> {
  const problems: Problems<PaymentDraft> = referenceProblems(draft, today);
  if (draft.amountRm === null || draft.amountRm < 0) {
    problems.amountRm = 'Enter the amount received.';
  } else if (priceProblem(draft.amountRm)) {
    problems.amountRm = priceProblem(draft.amountRm);
  } else if (totalSen !== undefined && toSen(draft.amountRm) !== totalSen) {
    problems.amountRm = `The payment must be exactly ${formatRm(totalSen)}, the booking total.`;
  }
  if (!draft.verified) {
    problems.verified = 'Confirm that you checked the payment.';
  }
  return problems;
}

export function referenceProblems(
  { reference, paidOn }: Pick<PaymentDraft, 'reference' | 'paidOn'>,
  today: string,
): Problems<Pick<PaymentDraft, 'reference' | 'paidOn'>> {
  const problems: Problems<Pick<PaymentDraft, 'reference' | 'paidOn'>> = {};
  const problem = textProblem(reference, REFERENCE_MAX_LENGTH, 'Enter the payment reference.');
  if (problem) {
    problems.reference = problem;
  }
  if (!paidOn || paidOn > today) {
    problems.paidOn = 'Choose the payment date, today or earlier.';
  }
  return problems;
}

/** Call only with a draft that has no problems. */
export function toPayment(draft: PaymentDraft): Payment {
  return {
    amountSen: toSen(draft.amountRm!),
    reference: draft.reference.trim(),
    paidOn: draft.paidOn,
    replacedEventId: draft.replacedEventId,
  };
}

function textProblem(text: string, maxLength: number, whenEmpty: string): string {
  // PostgreSQL counts characters, not UTF-16 code units.
  const length = Array.from(text.trim()).length;
  if (length === 0) {
    return whenEmpty;
  }
  return length > maxLength ? `Use ${maxLength} characters or fewer.` : '';
}

/** Uploads stay open until the end of the last day, as in publish_event. */
export function uploadsHaveEnded(eventDate: string, uploadDays: number, today: string): boolean {
  return addDays(eventDate, uploadDays) < today;
}
