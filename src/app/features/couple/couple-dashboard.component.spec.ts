import { daysUntil } from './couple-dashboard.component';

describe('daysUntil', () => {
  const today = new Date(2026, 11, 17, 21, 30);

  it('counts whole calendar days, ignoring the time of day', () => {
    expect(daysUntil(new Date(2026, 11, 18), today)).toBe(1);
    expect(daysUntil(new Date(2027, 8, 12), today)).toBe(269);
  });

  it('is zero on the wedding day and negative after it', () => {
    expect(daysUntil(new Date(2026, 11, 17), today)).toBe(0);
    expect(daysUntil(new Date(2026, 9, 18), today)).toBe(-60);
  });
});
