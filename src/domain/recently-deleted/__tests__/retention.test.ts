import { describe, expect, it } from 'vitest';
import {
  DEFAULT_RETENTION_DAYS,
  RETENTION_CHOICES,
  isExpired,
  parseRetention,
  removedByShortening,
  utcMillis,
} from '../..';

const DAY = 86_400_000;
const at = (deletedAt: number) => ({ deletedAt: utcMillis(deletedAt) });

describe('retention', () => {
  it('offers 7, 15 and 30 days, defaulting to 30', () => {
    expect(RETENTION_CHOICES).toEqual([7, 15, 30]);
    expect(DEFAULT_RETENTION_DAYS).toBe(30);
  });

  it('reads a stored choice, as a number or as text', () => {
    expect(parseRetention(7)).toBe(7);
    expect(parseRetention('15')).toBe(15);
  });

  it('reads anything else as 30', () => {
    for (const bad of [null, undefined, '', 'abc', 10, '10', 0, NaN, {}]) {
      expect(parseRetention(bad)).toBe(30);
    }
  });

  it('expires at the exact boundary in ms', () => {
    const item = at(1_000);
    expect(isExpired(item, 7, utcMillis(1_000 + 7 * DAY - 1))).toBe(false);
    expect(isExpired(item, 7, utcMillis(1_000 + 7 * DAY))).toBe(true);
  });

  describe('removedByShortening', () => {
    const now = utcMillis(100 * DAY);
    const expiredUnderAll = at(now - 40 * DAY);
    const mid = at(now - 20 * DAY);
    const recent = at(now - 3 * DAY);
    const all = [expiredUnderAll, mid, recent];

    it('drops nothing when the new value is not shorter', () => {
      expect(removedByShortening(all, 15, 30, now)).toEqual([]);
      expect(removedByShortening(all, 15, 15, now)).toEqual([]);
    });

    it('drops only items unexpired under the saved value but expired under the new one', () => {
      expect(removedByShortening(all, 30, 15, now)).toEqual([mid]);
    });

    it('never counts items already expired under the saved value', () => {
      expect(removedByShortening([expiredUnderAll], 30, 7, now)).toEqual([]);
    });

    it('drops nothing when the shorter value loses no visible item', () => {
      expect(removedByShortening([recent], 30, 7, now)).toEqual([]);
    });
  });
});
