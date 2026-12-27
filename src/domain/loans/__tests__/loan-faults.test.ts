import { describe, expect, it } from 'vitest';

import type { CivilDate } from '../../dates/civil-date';
import { datesFitInterval } from '../loan-faults';

const MONTHLY = { every: 1, unit: 'monthly' } as const;
const fits = (
  dates: readonly string[],
  made = 0,
  interval: Parameters<typeof datesFitInterval>[1] = MONTHLY,
) => datesFitInterval(dates as readonly CivilDate[], interval, made);

describe('datesFitInterval', () => {
  it.each([
    ['31 Jan, 28 Feb, 31 Mar', ['2027-01-31', '2027-02-28', '2027-03-31'], true],
    ['January paid', ['2027-02-28', '2027-03-31', '2027-04-30'], true],
    ['28 Feb, 28 Mar', ['2027-02-28', '2027-03-28'], true],
    ['31 Jan, 28 Feb, 28 Mar', ['2027-01-31', '2027-02-28', '2027-03-28'], false],
    ['a middle row moved by hand', ['2027-01-10', '2027-02-12', '2027-03-10'], false],
    ['the first row moved by hand', ['2027-01-05', '2027-02-10', '2027-03-10'], false],
    ['a 5-weekly set', ['2027-01-10', '2027-02-14', '2027-03-21'], false],
    ['one date twice', ['2027-01-10', '2027-01-10', '2027-02-10'], false],
  ])('monthly: %s', (_, dates, expected) => {
    expect(fits(dates)).toBe(expected);
  });

  it('leaves out no more steps than were paid', () => {
    const gap = ['2027-01-10', '2027-04-10'];
    expect(fits(gap, 2)).toBe(true);
    expect(fits(gap, 1)).toBe(false);
  });

  it('takes a 5-weekly set on a 5-weekly Loan', () => {
    const dates = ['2027-01-10', '2027-02-14', '2027-03-21'];
    expect(fits(dates, 0, { every: 5, unit: 'weekly' })).toBe(true);
  });

  it('keeps the first date to the day by years too', () => {
    const yearly = { every: 1, unit: 'yearly' } as const;
    expect(fits(['2027-01-10', '2028-01-10'], 0, yearly)).toBe(true);
    expect(fits(['2027-01-05', '2028-01-10'], 0, yearly)).toBe(false);
  });

  it('takes no empty set', () => {
    expect(fits([])).toBe(false);
  });

  it('stops counting at the most steps of a Series', () => {
    // 4,000 weeks apart.
    const far = ['2027-01-10', '2103-09-09'];
    expect(fits(far, 5000, { every: 1, unit: 'weekly' })).toBe(false);
  });
});
