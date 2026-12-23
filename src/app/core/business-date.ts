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
