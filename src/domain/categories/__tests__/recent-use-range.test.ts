import { describe, expect, it } from 'vitest';
import { recentUseRange } from '@/domain';
import { day } from '../../__tests__/standard-entry-fixtures';

const range = (from: string, to: string) => ({ from: day(from), to: day(to) });

describe('the last 12 months', () => {
  it('runs from 3 January 2026 to 2 January 2027 on 2 January 2027 (R13)', () => {
    expect(recentUseRange(day('2027-01-02'))).toEqual(range('2026-01-03', '2027-01-02'));
  });

  it('starts the day after the same date a year ago in mid-year (R13)', () => {
    expect(recentUseRange(day('2027-06-15'))).toEqual(range('2026-06-16', '2027-06-15'));
  });

  it('takes in 29 February on 28 February 2029 (R13)', () => {
    expect(recentUseRange(day('2029-02-28'))).toEqual(range('2028-02-29', '2029-02-28'));
  });

  it('starts on 2 March 2028 on 1 March 2029 (R13)', () => {
    expect(recentUseRange(day('2029-03-01'))).toEqual(range('2028-03-02', '2029-03-01'));
  });

  // 29 February 2027 does not exist, so R13 does not fix the first day.
  it('ends today and starts around 1 March 2027 on 29 February 2028 (R13)', () => {
    const { from, to } = recentUseRange(day('2028-02-29'));
    expect(to).toEqual(day('2028-02-29'));
    expect([day('2027-03-01'), day('2027-03-02')]).toContainEqual(from);
  });
});
