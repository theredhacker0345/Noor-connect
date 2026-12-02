import { describe, expect, it } from 'vitest';
import { findNextHijriDate, getDaysUntilHijriDate, isHijriLeapYear, toHijri } from './hijri-tabular';

// Verified against api.aladhan.com in the v2.5.1 calendar fix.
describe('tabular Hijri calendar', () => {
  it('matches known 1447 dates', () => {
    expect(toHijri(new Date(2026, 1, 18, 12))).toMatchObject({ year: 1447, month: 9, day: 1 });
    expect(toHijri(new Date(2026, 2, 20, 12))).toMatchObject({ year: 1447, month: 10, day: 1 });
    expect(toHijri(new Date(2026, 4, 27, 12))).toMatchObject({ year: 1447, month: 12, day: 10 });
  });

  it('uses the civil 30-year leap cycle', () => {
    expect(isHijriLeapYear(1447)).toBe(true); // 1447 % 30 === 7
    expect(isHijriLeapYear(1446)).toBe(false); // 1446 % 30 === 6
  });

  it('counts down to a Hijri target without estimating month lengths', () => {
    expect(getDaysUntilHijriDate(new Date(2026, 1, 18, 12), 9, 1)).toBe(0);
    expect(getDaysUntilHijriDate(new Date(2026, 1, 17, 12), 9, 1)).toBe(1);
  });

  it('finds the next occurrence and converts it back', () => {
    const next = findNextHijriDate(new Date(2026, 1, 17, 12), 9, 1);
    expect(next).not.toBeNull();
    expect(toHijri(next!)).toMatchObject({ year: 1447, month: 9, day: 1 });
  });
});
