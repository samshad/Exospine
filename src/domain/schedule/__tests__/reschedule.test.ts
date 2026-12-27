import { describe, expect, it } from 'vitest';
import { needsMoveQuestion, rescheduleFields, nextDueOn, seriesAnchor, type Entry } from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';

function bill(over: Partial<Entry> = {}): Entry {
  return standardEntry({
    status: 'scheduled',
    scheduleKind: 'repeating',
    dueOn: day('2027-02-05'),
    seriesOn: day('2027-02-05'),
    repeatEvery: 1,
    repeatUnit: 'monthly',
    ...over,
  });
}

describe('needsMoveQuestion', () => {
  it('asks only for a waiting Repeating or Subscription Entry whose date changed', () => {
    expect(needsMoveQuestion(bill(), day('2027-02-08'))).toBe(true);
    expect(needsMoveQuestion(bill({ scheduleKind: 'subscription' }), day('2027-02-08'))).toBe(true);
    expect(needsMoveQuestion(bill(), day('2027-02-05'))).toBe(false);
    expect(needsMoveQuestion(null, day('2027-02-08'))).toBe(false);
    expect(needsMoveQuestion(bill({ status: 'posted' }), day('2027-02-08'))).toBe(false);
    expect(needsMoveQuestion(bill({ scheduleKind: 'upcoming' }), day('2027-02-08'))).toBe(false);
  });
});

describe('rescheduleFields', () => {
  it('moves the due date of a waiting Upcoming Entry (story 26)', () => {
    const upcoming = bill({ scheduleKind: 'upcoming', seriesOn: null });
    expect(rescheduleFields(upcoming, day('2027-03-01'), null)).toEqual({
      dueOn: '2027-03-01',
      seriesOn: null,
      seriesDay: null,
    });
  });

  it('keeps the Series date on "Only this one", so the next is still on the 5th (story 28)', () => {
    const moved = rescheduleFields(bill(), day('2027-02-08'), 'only-this');
    expect(moved).toEqual({ dueOn: '2027-02-08', seriesOn: '2027-02-05', seriesDay: null });
    const row = { ...bill(), ...moved };
    const anchor = seriesAnchor(row);
    expect(anchor === null ? null : nextDueOn(row, anchor)).toBe('2027-03-05');
  });

  it('pins the Series date of a row that had none, before its Due date moves (story 28)', () => {
    const later = bill({ seriesOn: null });
    expect(rescheduleFields(later, day('2027-01-30'), 'only-this').seriesOn).toBe('2027-02-05');
  });

  it('moves the whole Series on "This and later ones", keeping a 29th to 31st as the day', () => {
    expect(rescheduleFields(bill(), day('2027-02-08'), 'this-and-later')).toEqual({
      dueOn: '2027-02-08',
      seriesOn: '2027-02-08',
      seriesDay: null,
    });
    expect(rescheduleFields(bill(), day('2027-01-31'), 'this-and-later').seriesDay).toBe(31);
  });
});
