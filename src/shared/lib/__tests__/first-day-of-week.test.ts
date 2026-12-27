import { describe, expect, it } from 'vitest';

import { localeFirstDayOfWeek, weekStartFor } from '../first-day-of-week';

describe('first day of week', () => {
  it("gives the locale's first day, Sunday when unknown", () => {
    expect(localeFirstDayOfWeek('en-US')).toBe(0);
    expect(localeFirstDayOfWeek('en-GB')).toBe(1);
    expect(localeFirstDayOfWeek(undefined)).toBe(0);
  });

  it('follows the preference, and the locale for "System" (-1)', () => {
    expect(weekStartFor(-1, 'en-US')).toBe(0);
    expect(weekStartFor(-1, 'en-GB')).toBe(1);
    expect(weekStartFor(0, 'en-GB')).toBe(0);
    expect(weekStartFor(1, 'en-US')).toBe(1);
  });
});
