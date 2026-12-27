import { describe, expect, it } from 'vitest';
import {
  presetOf,
  isRepeatLength,
  REPEAT_CAPS,
  SCHEDULE_PRESETS,
  scheduleOfPreset,
  type SchedulePreset,
} from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

const ends = (preset: SchedulePreset) => (preset === 'one-time' ? day('2026-12-31') : null);

describe('schedule presets (stories 20 to 22)', () => {
  it('lists the seven pills in editor order', () => {
    expect(SCHEDULE_PRESETS).toEqual([
      'ongoing',
      'monthly',
      'weekly',
      'every-2-weeks',
      'yearly',
      'one-time',
      'custom-repeat',
    ]);
  });

  it.each(SCHEDULE_PRESETS.filter((p) => p !== 'custom-repeat'))('round-trips %s', (preset) => {
    const stored = scheduleOfPreset(preset);
    expect(presetOf({ ...stored, endDate: ends(preset) })).toBe(preset);
  });

  it('stores each pill as unit and length', () => {
    expect(scheduleOfPreset('monthly')).toEqual({ periodUnit: 'monthly', periodLength: 1 });
    expect(scheduleOfPreset('every-2-weeks')).toEqual({ periodUnit: 'weekly', periodLength: 2 });
    expect(scheduleOfPreset('yearly')).toEqual({ periodUnit: 'yearly', periodLength: 1 });
    expect(scheduleOfPreset('ongoing')).toEqual({ periodUnit: 'custom', periodLength: 1 });
    expect(scheduleOfPreset('one-time')).toEqual({ periodUnit: 'custom', periodLength: 1 });
  });

  it('keeps a repeating pill when an end date is set', () => {
    expect(presetOf({ periodUnit: 'monthly', periodLength: 1, endDate: day('2027-01-01') })).toBe(
      'monthly',
    );
  });

  it('reads any other repeat as custom repeat and stores the chosen unit and length', () => {
    const stored = scheduleOfPreset('custom-repeat', { unit: 'monthly', length: 3 });
    expect(stored).toEqual({ periodUnit: 'monthly', periodLength: 3 });
    expect(presetOf({ ...stored, endDate: null })).toBe('custom-repeat');
    const daily = scheduleOfPreset('custom-repeat', { unit: 'daily', length: 1 });
    expect(presetOf({ ...daily, endDate: null })).toBe('custom-repeat');
    expect(presetOf({ periodUnit: 'weekly', periodLength: 3, endDate: null })).toBe(
      'custom-repeat',
    );
    expect(presetOf({ periodUnit: 'yearly', periodLength: 2, endDate: null })).toBe(
      'custom-repeat',
    );
  });

  it('caps repeats at days 1000, weeks 500, months 100, years 10', () => {
    expect(REPEAT_CAPS).toEqual({ daily: 1000, weekly: 500, monthly: 100, yearly: 10 });
  });
});

describe('isRepeatLength (code-review fix A)', () => {
  it('accepts whole numbers from 1 and nothing else', () => {
    expect([1, 2, 1000].map(isRepeatLength)).toEqual([true, true, true]);
    expect([0, -1, 1.5, Number.NaN, Infinity].map(isRepeatLength)).toEqual([
      false,
      false,
      false,
      false,
      false,
    ]);
  });
});
