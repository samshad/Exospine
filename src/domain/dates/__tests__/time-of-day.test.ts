import { describe, expect, it } from 'vitest';

import { formatTimeOfDay, formatTimeOfDayToMinute, MAX_TIME_OF_DAY, parseTimeOfDay } from '../..';

describe('time of day', () => {
  it('round-trips the time input text', () => {
    expect(formatTimeOfDayToMinute(9 * 3600 + 5 * 60)).toBe('09:05');
    expect(parseTimeOfDay('09:05')).toBe(32700);
    expect(parseTimeOfDay('')).toBeNull();
    expect(parseTimeOfDay('25:00')).toBeNull();
  });

  it('reads H:MM, HH:MM and HH:MM:SS as whole seconds since midnight', () => {
    expect(parseTimeOfDay('9:05')).toBe(32700);
    expect(parseTimeOfDay(' 09:05 ')).toBe(32700);
    expect(parseTimeOfDay('09:30:05')).toBe(34205);
    expect(parseTimeOfDay('23:59:59')).toBe(MAX_TIME_OF_DAY);
  });

  it('refuses out-of-range or malformed text', () => {
    expect(parseTimeOfDay('09:60')).toBeNull();
    expect(parseTimeOfDay('09:05:60')).toBeNull();
    expect(parseTimeOfDay('9')).toBeNull();
    expect(parseTimeOfDay('ab:cd')).toBeNull();
  });

  it('formats HH:MM, adding seconds only when set', () => {
    expect(formatTimeOfDay(0)).toBe('00:00');
    expect(formatTimeOfDay(32700)).toBe('09:05');
    expect(formatTimeOfDay(34205)).toBe('09:30:05');
  });

  it('formats to the minute for a time input', () => {
    expect(formatTimeOfDayToMinute(34205)).toBe('09:30');
  });
});
