import { describe, expect, it } from 'vitest';

import {
  CYCLE_START_DAYS,
  DEFAULT_CYCLE_START_DAY,
  isCycleStartDay,
  parseCycleStartDay,
} from '../cycle-start-day';

describe('isCycleStartDay', () => {
  it('accepts whole days 1 to 31 only', () => {
    for (const ok of [1, 15, 31]) expect(isCycleStartDay(ok)).toBe(true);
    for (const bad of [0, 32, -1, 2.5, Number.NaN]) expect(isCycleStartDay(bad)).toBe(false);
  });
});

describe('parseCycleStartDay', () => {
  it('reads no row, out of range, a fraction and text as 1', () => {
    for (const bad of [undefined, '0', '32', '2.5', 'x']) {
      expect(parseCycleStartDay(bad)).toBe(1);
    }
  });

  it('reads a day from 1 to 31', () => {
    expect(parseCycleStartDay('25')).toBe(25);
    expect(parseCycleStartDay('31')).toBe(31);
  });

  it('lists days 1 to 31 and defaults to 1', () => {
    expect(CYCLE_START_DAYS).toHaveLength(31);
    expect(CYCLE_START_DAYS[0]).toBe(1);
    expect(CYCLE_START_DAYS[30]).toBe(31);
    expect(DEFAULT_CYCLE_START_DAY).toBe(1);
  });
});
