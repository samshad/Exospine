import { describe, expect, it } from 'vitest';
import { addDays, projectSeries, type DateRange, type Entry } from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';

const range = (from: string, to: string): DateRange => ({ from: day(from), to: day(to) });

function waiting(over: Partial<Entry>): Entry {
  return standardEntry({
    status: 'scheduled',
    scheduleKind: 'repeating',
    dueOn: day('2027-02-01'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    ...over,
  });
}

describe('projectSeries', () => {
  it('marks March 1 planned when only February is stored (story 78)', () => {
    expect(projectSeries(waiting({}), range('2027-03-01', '2027-03-31'))).toEqual(['2027-03-01']);
  });

  it('lists only dates after the anchor, inside the range', () => {
    const rent = waiting({});
    expect(projectSeries(rent, range('2027-02-01', '2027-02-28'))).toEqual([]);
    expect(projectSeries(rent, range('2027-02-01', '2027-05-31'))).toEqual([
      '2027-03-01',
      '2027-04-01',
      '2027-05-01',
    ]);
  });

  it('follows month-end, the end date and the step cap (story 79)', () => {
    const bill = waiting({ dueOn: day('2027-01-31') });
    expect(projectSeries(bill, range('2027-02-01', '2027-04-30'))).toEqual([
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
    const ending = waiting({ dueOn: day('2027-01-31'), repeatEndOn: day('2027-03-15') });
    expect(projectSeries(ending, range('2027-02-01', '2027-12-31'))).toEqual(['2027-02-28']);
    const daily = waiting({ dueOn: day('2027-01-01'), repeatUnit: 'daily' });
    const dates = projectSeries(daily, range('2026-01-01', '2099-12-31'));
    expect(dates).toHaveLength(3660);
    const lastDate = dates[dates.length - 1];
    if (lastDate === undefined) throw new Error('fixture');
    expect(projectSeries(daily, { from: addDays(lastDate, 1), to: day('2099-12-31') })).toEqual([]);
  });

  it('adds no second date in a period where the Series date was moved away (story 28)', () => {
    const moved = waiting({ dueOn: day('2027-01-30'), seriesOn: day('2027-02-05'), seriesDay: 5 });
    expect(projectSeries(moved, range('2027-02-01', '2027-02-28'))).toEqual([]);
    expect(projectSeries(moved, range('2027-03-01', '2027-03-31'))).toEqual(['2027-03-05']);
  });

  it('plans no date for a bill whose next one is already made (#700, L307)', () => {
    const both = range('2027-01-01', '2027-02-28');
    const planned = (bill: Entry) => [bill.dueOn, ...projectSeries(bill, both)];
    const rent = waiting({ dueOn: day('2027-01-05') });
    const switched = waiting({
      dueOn: day('2027-01-31'),
      seriesOn: day('2026-12-05'),
      seriesDay: 5,
      nextOccurrenceCreated: true,
    });
    expect(planned(rent)).toEqual(['2027-01-05', '2027-02-05']);
    expect(planned(switched)).toEqual(['2027-01-31']);
    expect(projectSeries(switched, range('2027-01-01', '2027-12-31'))).toEqual([]);
  });

  it('has nothing for Upcoming or a plain Entry (Q15)', () => {
    const upcoming = waiting({ scheduleKind: 'upcoming', repeatEvery: null, repeatUnit: null });
    expect(projectSeries(upcoming, range('2027-02-01', '2027-12-31'))).toEqual([]);
    expect(
      projectSeries(waiting({ scheduleKind: null }), range('2027-02-01', '2027-12-31')),
    ).toEqual([]);
  });
});
