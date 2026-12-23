import { addDays, daysUntil } from './business-date';

describe('business dates', () => {
  it('counts calendar days until, on and after a date', () => {
    expect(daysUntil('2026-12-18', '2026-12-17')).toBe(1);
    expect(daysUntil('2027-09-12', '2026-12-17')).toBe(269);
    expect(daysUntil('2026-12-17', '2026-12-17')).toBe(0);
    expect(daysUntil('2026-10-18', '2026-12-17')).toBe(-60);
  });

  it('adds days across a month', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02');
  });
});
