/** Deadlines are Malaysian calendar dates. `en-CA` formats them as `YYYY-MM-DD`. */
export function todayInMalaysia(): string {
  return new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kuala_Lumpur' });
}
