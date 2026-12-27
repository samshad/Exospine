import { describe, expect, it } from 'vitest';
import { checkSchedule, REPEAT_EVERY_MAX, upcomingDate, type ScheduleCheckInput } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

const base: ScheduleCheckInput = {
  choice: 'repeating',
  everyText: '1',
  endOn: null,
  date: day('2027-03-10'),
  today: day('2027-03-01'),
  storedDueOn: null,
};
const check = (over: Partial<ScheduleCheckInput>) => checkSchedule({ ...base, ...over });

describe('upcomingDate (story 4)', () => {
  const today = day('2027-03-01');
  it('moves today or earlier to tomorrow and keeps a later date', () => {
    expect(upcomingDate(day('2027-03-01'), today)).toBe('2027-03-02');
    expect(upcomingDate(day('2027-02-10'), today)).toBe('2027-03-02');
    expect(upcomingDate(day('2027-03-02'), today)).toBe('2027-03-02');
  });
});

describe('checkSchedule', () => {
  it('refuses an Upcoming date of today or earlier on a new Entry (story 5)', () => {
    expect(check({ choice: 'upcoming', date: day('2027-03-01') })).toEqual(['upcoming-not-future']);
    expect(check({ choice: 'upcoming', date: day('2027-02-01') })).toEqual(['upcoming-not-future']);
    expect(check({ choice: 'upcoming', date: day('2027-03-02') })).toEqual([]);
  });

  it('lets a stored overdue Upcoming Entry keep its date, but not take another past one (story 5)', () => {
    const stored = day('2027-02-01');
    expect(check({ choice: 'upcoming', date: stored, storedDueOn: stored })).toEqual([]);
    expect(check({ choice: 'upcoming', date: day('2027-02-02'), storedDueOn: stored })).toEqual([
      'upcoming-not-future',
    ]);
  });

  it('accepts Every 1 to 1000 only (story 8)', () => {
    expect(check({ everyText: '1' })).toEqual([]);
    expect(check({ everyText: ` ${String(REPEAT_EVERY_MAX)} ` })).toEqual([]);
    for (const text of ['', '0', '1001', '-1', '1.5', 'abc', '2 weeks']) {
      expect(check({ everyText: text }), text).toEqual(['every']);
    }
  });

  it('refuses an end date before the start date (story 10)', () => {
    expect(check({ endOn: day('2027-03-09') })).toEqual(['end-before-start']);
    expect(check({ endOn: day('2027-03-10') })).toEqual([]);
    expect(check({ choice: 'subscription', endOn: day('2027-03-09'), everyText: '0' })).toEqual([
      'every',
      'end-before-start',
    ]);
  });

  it('checks nothing for None, and ignores Every for Upcoming', () => {
    expect(check({ choice: 'none', everyText: '', date: day('2027-01-01') })).toEqual([]);
    expect(check({ choice: 'upcoming', everyText: '', date: day('2027-04-01') })).toEqual([]);
  });
});
