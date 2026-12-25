/** Digits with the country code, as WhatsApp links and the database need them. */
const PHONE_PATTERN = /^[1-9][0-9]{7,14}$/;
const MALAYSIA_CODE = '60';

/**
 * Turns a typed number such as `+60 12-345 6789` or `012-345 6789` into `60123456789`. A number from
 * another country needs its `+`. Returns null for anything else, so `12-345 6789` is not read as foreign.
 */
export function toPhoneDigits(text: string): string | null {
  const typed = text.replace(/[\s()-]/g, '');
  let digits: string;
  if (/^0[1-9]/.test(typed)) {
    digits = MALAYSIA_CODE + typed.slice(1);
  } else if (typed.startsWith('+')) {
    digits = typed.slice(1);
  } else if (typed.startsWith(MALAYSIA_CODE)) {
    digits = typed;
  } else {
    return null;
  }
  // Some people write the 0 as well: +60 (0)12-345 6789.
  digits = digits.replace(/^600/, MALAYSIA_CODE);
  return PHONE_PATTERN.test(digits) ? digits : null;
}

export const formatPhone = (digits: string): string => `+${digits}`;

/** Opens a WhatsApp chat with the number, with a message that the sender can still change. */
export const whatsappUrl = (digits: string, message: string): string =>
  `https://wa.me/${digits}?text=${encodeURIComponent(message)}`;
