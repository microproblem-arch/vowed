const DAY_MS = 24 * 60 * 60 * 1000;

/** Deadlines are Malaysian calendar dates. `en-CA` formats them as `YYYY-MM-DD`. */
export function todayInMalaysia(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
}

/** Adds days to a calendar date such as `2027-06-19`, without time zones. */
export function addDays(date: string, days: number): string {
  const result = new Date(`${date}T00:00:00Z`);
  result.setUTCDate(result.getUTCDate() + days);
  return result.toISOString().slice(0, 10);
}

/** Days from today until a calendar date. Negative once the date has passed. */
export function daysUntil(date: string, today = todayInMalaysia()): number {
  return (Date.parse(`${date}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS;
}
