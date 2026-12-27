import { describe, expect, it } from 'vitest';
import { planResolution, utcMillis, type Entry } from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';
import { id } from './schedule-fixtures';

function rent(): Entry {
  return standardEntry({
    id: id('rent1'),
    status: 'scheduled',
    scheduleKind: 'repeating',
    occurredOn: day('2027-01-31'),
    dueOn: day('2027-01-31'),
    seriesOn: day('2027-01-31'),
    seriesDay: 31,
    seriesId: 'rent1',
    repeatEvery: 1,
    repeatUnit: 'monthly',
  });
}

/** Pays `row` on its own due date and returns the occurrence that waits after it. */
function payAndTakeNext(row: Entry, nextId: string): Entry {
  const { next } = planResolution([row], {
    action: 'pay',
    paidOn: row.dueOn ?? row.occurredOn,
    amount: null,
    fromNowOn: false,
    nextIds: [id(nextId)],
    nextGroup: null,
    now: utcMillis(5_000),
  });
  const [made] = next;
  if (made === undefined) throw new Error('no next occurrence');
  return made;
}

describe('a monthly row due on the 31st', () => {
  it('goes to the last day of a short month and back to the 31st', () => {
    const february = payAndTakeNext(rent(), 'rent2');
    const march = payAndTakeNext(february, 'rent3');
    const april = payAndTakeNext(march, 'rent4');

    expect([february.dueOn, march.dueOn, april.dueOn]).toEqual([
      '2027-02-28',
      '2027-03-31',
      '2027-04-30',
    ]);
  });
});
