import { describe, expect, it } from 'vitest';

import * as domain from '../..';
import { periodOf, waitingRanges, cycleOf, customPeriod } from '../..';
import { day } from '../../__tests__/standard-entry-fixtures';

const today = day('2026-03-10');

describe('waitingRanges', () => {
  it('splits the month holding today at today, on the Due date', () => {
    expect(waitingRanges(periodOf('month', today), today)).toEqual({
      overdue: { from: '2026-03-01', to: '2026-03-09' },
      dueLater: { from: '2026-03-10', to: '2026-03-31' },
    });
  });
  it('makes a past month all Overdue', () => {
    expect(waitingRanges(periodOf('month', day('2026-02-12')), today)).toEqual({
      overdue: { from: '2026-02-01', to: '2026-02-28' },
      dueLater: null,
    });
  });
  it('makes a future month all Due later', () => {
    expect(waitingRanges(periodOf('month', day('2026-04-02')), today)).toEqual({
      overdue: null,
      dueLater: { from: '2026-04-01', to: '2026-04-30' },
    });
  });
  it('gives All time everything up to yesterday and from today', () => {
    expect(waitingRanges(periodOf('all-time', today), today)).toEqual({
      overdue: { from: null, to: '2026-03-09' },
      dueLater: { from: '2026-03-10', to: null },
    });
  });
  it('keeps Cycle and Custom bounds', () => {
    expect(waitingRanges(cycleOf(today, 5), today)).toEqual({
      overdue: { from: '2026-03-05', to: '2026-03-09' },
      dueLater: { from: '2026-03-10', to: '2026-04-04' },
    });
    const custom = customPeriod(day('2026-03-08'), day('2026-03-10'));
    if (custom === null) throw new Error('custom period');
    expect(waitingRanges(custom, today)).toEqual({
      overdue: { from: '2026-03-08', to: '2026-03-09' },
      dueLater: { from: '2026-03-10', to: '2026-03-10' },
    });
  });
  it('gives no Overdue when the period starts today', () => {
    const custom = customPeriod(today, day('2026-03-12'));
    if (custom === null) throw new Error('custom period');
    expect(waitingRanges(custom, today).overdue).toBeNull();
  });
});

describe('the domain exports (#384 rule 4)', () => {
  it('no longer names a list of waiting types', () => {
    expect(Object.keys(domain)).not.toContain('WAITING_TYPES');
  });
});
