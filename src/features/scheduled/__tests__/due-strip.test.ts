import { testAccount, testCategory, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, CategoryId, CivilDate, Entry, EntryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { dueStrip, DUE_STRIP_ROWS } from '../model/due-strip';
import { buildScheduledGroups, type ScheduledLookups } from '../model/scheduled-page';

const day = (value: string) => value as CivilDate;
const TODAY = day('2026-12-12');
const lookups: ScheduledLookups = {
  accounts: [
    testAccount({ id: 'cash' as AccountId, name: 'Cash' }),
    testAccount({ id: 'savings' as AccountId, name: 'Savings' }),
  ],
  books: [],
  categories: [testCategory({ id: 'cat-1' as CategoryId, name: 'Food' })],
};
const waiting = (id: string, dueOn: string, over: Partial<Entry> = {}) =>
  testEntry({
    id: id as EntryId,
    accountId: 'cash' as AccountId,
    categoryId: 'cat-1' as CategoryId,
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: day(dueOn),
    dueOn: day(dueOn),
    ...over,
  });
const strip = (entries: readonly Entry[]) =>
  dueStrip(buildScheduledGroups(entries, TODAY, lookups));

describe('dueStrip', () => {
  it('is absent when nothing is overdue or due today (story 5)', () => {
    expect(strip([])).toBeNull();
    expect(strip([waiting('later', '2026-12-20')])).toBeNull();
  });

  it('leaves a Balance Correction out, also of "+N more" (#714)', () => {
    const correction = waiting('c', '2026-12-01', { kind: 'balance-correction' });
    expect(strip([correction])).toBeNull();
    const result = strip([
      correction,
      ...['a', 'b', 'd', 'e'].map((id) => waiting(id, '2026-12-10')),
    ]);
    expect(result?.rows.map((row) => row.entry.id)).toEqual(['a', 'b', 'd']);
    expect(result?.more).toBe('+1 more');
  });

  it('lists overdue rows oldest first, then due today, and never due later (story 2)', () => {
    const result = strip([
      waiting('later', '2026-12-20'),
      waiting('today', '2026-12-12'),
      waiting('new', '2026-12-11'),
      waiting('old', '2026-12-01'),
    ]);
    expect(result?.rows.map((row) => row.entry.id)).toEqual(['old', 'new', 'today']);
    expect(result?.more).toBeNull();
  });

  it('counts a Transfer as one row with both halves (story 7)', () => {
    const halves = testTransfer('t', 'cash' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-10'),
      occurredOn: day('2026-12-10'),
    });
    const result = strip(halves);
    expect(result?.rows).toHaveLength(1);
    expect(result?.rows[0]?.halves).toHaveLength(2);
  });

  it('shows three rows, then "+N more" counting the rest (story 16)', () => {
    const entries = ['a', 'b', 'c', 'd', 'e'].map((id, i) =>
      waiting(id, `2026-12-0${String(i + 1)}`),
    );
    const result = strip(entries);
    expect(DUE_STRIP_ROWS).toBe(3);
    expect(result?.rows.map((row) => row.entry.id)).toEqual(['a', 'b', 'c']);
    expect(result?.more).toBe('+2 more');
  });

  it('shows no "+N more" for exactly three rows', () => {
    const result = strip(['a', 'b', 'c'].map((id) => waiting(id, '2026-12-10')));
    expect(result?.rows).toHaveLength(3);
    expect(result?.more).toBeNull();
  });
});
