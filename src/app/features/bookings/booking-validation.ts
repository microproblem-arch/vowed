import { toSen } from '../packages/package-validation';
import type { Payment, WeddingDetails } from './booking.service';

/** The form's values. A cleared number field is null. */
export type DetailsDraft = Omit<WeddingDetails, 'expectedAttendance'> & {
  expectedAttendance: number | null;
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

export function paymentProblems(draft: PaymentDraft, today: string): Problems<PaymentDraft> {
  const problems: Problems<PaymentDraft> = {};
  if (draft.amountRm === null || draft.amountRm < 0) {
    problems.amountRm = 'Enter the amount received.';
  } else if (draft.amountRm !== toSen(draft.amountRm) / 100) {
    problems.amountRm = 'Use at most two decimal places.';
  }
  const referenceProblem = textProblem(
    draft.reference,
    REFERENCE_MAX_LENGTH,
    'Enter the payment reference.',
  );
  if (referenceProblem) {
    problems.reference = referenceProblem;
  }
  if (!draft.paidOn || draft.paidOn > today) {
    problems.paidOn = 'Choose the payment date, today or earlier.';
  }
  if (!draft.verified) {
    problems.verified = 'Confirm that you checked the payment.';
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
  const lastDay = new Date(`${eventDate}T00:00:00Z`);
  lastDay.setUTCDate(lastDay.getUTCDate() + uploadDays);
  return lastDay.toISOString().slice(0, 10) < today;
}
