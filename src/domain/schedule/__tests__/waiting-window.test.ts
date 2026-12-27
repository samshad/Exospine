import { describe, expect, it } from 'vitest';
import { compareWaiting, parseEntryId, waitingWindow, type Entry } from '../..';
import { day, standardEntry } from '../../__tests__/standard-entry-fixtures';

function e(id: string, over: Partial<Entry>): Entry {
  const parsed = parseEntryId(id);
  if (!parsed.ok) throw new Error('fixture');
  return standardEntry({ id: parsed.value, status: 'scheduled', ...over });
}

describe('waitingWindow (story 57)', () => {
  const today = day('2027-03-10');
  it('splits Overdue, Due today and Due later', () => {
    expect(waitingWindow(day('2027-03-09'), today)).toBe('overdue');
    expect(waitingWindow(day('2027-03-10'), today)).toBe('due-today');
    expect(waitingWindow(day('2027-03-11'), today)).toBe('due-later');
  });
});

describe('compareWaiting (story 57)', () => {
  it('sorts by due date, then date, then id', () => {
    const list = [
      e('d', { dueOn: day('2027-03-12'), occurredOn: day('2027-03-12') }),
      e('c', { dueOn: day('2027-03-10'), occurredOn: day('2027-03-10') }),
      e('b', { dueOn: day('2027-03-10'), occurredOn: day('2027-03-09') }),
      e('a', { dueOn: day('2027-03-10'), occurredOn: day('2027-03-10') }),
    ];
    expect([...list].sort(compareWaiting).map((x) => x.id)).toEqual(['b', 'a', 'c', 'd']);
  });

  it('is zero for the same Entry', () => {
    const x = e('x', { dueOn: day('2027-03-10') });
    expect(compareWaiting(x, x)).toBe(0);
  });
});
