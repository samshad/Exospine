import { testAccount, testBook, testCategory, testEntry, testTransfer } from '@/db/testing';
import type { AccountId, BookId, CategoryId, CivilDate, Entry, EntryId } from '@/domain';
import { describe, expect, it } from 'vitest';

import { paidBatchText, undidText, withLoanUndos } from '../model/batch-texts';
import {
  buildScheduledGroups,
  emptyText,
  hasDueRows,
  type ScheduledLookups,
} from '../model/scheduled-page';

const day = (value: string) => value as CivilDate;
const TODAY = day('2026-12-12');
const lookups: ScheduledLookups = {
  accounts: [testAccount({ id: 'cash' as AccountId, name: 'Cash' })],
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
const build = (entries: readonly Entry[], l = lookups) => buildScheduledGroups(entries, TODAY, l);

describe('buildScheduledGroups', () => {
  it('groups by Due date against today, in order, and leaves empty groups out (story 59)', () => {
    const groups = build([
      waiting('later', '2026-12-20'),
      waiting('over', '2026-12-10'),
      waiting('today', '2026-12-12'),
    ]);
    expect(groups.map((g) => [g.heading, g.items.map((i) => i.entry.id)])).toEqual([
      ['Overdue', ['over']],
      ['Due today', ['today']],
      ['Due later', ['later']],
    ]);
    expect(build([waiting('later', '2026-12-20')]).map((g) => g.heading)).toEqual(['Due later']);
  });

  it('lists a group by Due date, then id, and shows the due text (story 59)', () => {
    const [group] = build([
      waiting('b', '2026-12-11'),
      waiting('a', '2026-12-11'),
      waiting('z', '2026-12-09'),
    ]);
    expect(group?.items.map((i) => i.entry.id)).toEqual(['z', 'a', 'b']);
    expect(group?.items[0]?.dueText).toBe('due Dec 9, 2026');
    expect(group?.items[0]).toMatchObject({ accountName: 'Cash', categoryName: 'Food' });
  });

  it('makes one row of both Transfer halves, From first (story 59)', () => {
    const [out, into] = testTransfer('t', 'cash' as AccountId, 'savings' as AccountId, {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: day('2026-12-12'),
    });
    const groups = build([into, out], {
      ...lookups,
      accounts: [...lookups.accounts, testAccount({ id: 'savings' as AccountId, name: 'Savings' })],
    });
    expect(groups[0]?.items).toHaveLength(1);
    expect(groups[0]?.items[0]).toMatchObject({
      pair: { fromName: 'Cash', toName: 'Savings' },
      entry: { id: 't-out' },
    });
    expect(groups[0]?.items[0]?.halves.map((half) => half.id)).toEqual(['t-out', 't-in']);
  });

  it('holds just the Entry as the half of a plain row (stories 60, 61)', () => {
    const [group] = build([waiting('a', '2026-12-10')]);
    expect(group?.items[0]?.halves.map((half) => half.id)).toEqual(['a']);
  });

  it('marks an archived Book or Category and keeps the row actionable (story 59)', () => {
    const books = [testBook({ id: 'biz' as BookId, isArchived: true })];
    const categories = [testCategory({ id: 'cat-1' as CategoryId, isArchived: true })];
    const [first] = build([waiting('a', '2026-12-10', { bookId: 'biz' as BookId })], {
      ...lookups,
      books,
      categories,
    });
    expect(first?.items[0]).toMatchObject({ marker: 'Archived book', readOnly: false });
    const [second] = build([waiting('b', '2026-12-10')], { ...lookups, categories });
    expect(second?.items[0]).toMatchObject({ marker: 'Archived category', readOnly: false });
  });

  it('shows a row on a Closed Account read-only with no marker (stories 72, 73)', () => {
    const accounts = [testAccount({ id: 'cash' as AccountId, name: 'Cash', isClosed: true })];
    const [group] = build(
      [waiting('a', '2026-12-10'), waiting('s', '2026-12-10', { scheduleKind: 'subscription' })],
      { ...lookups, accounts },
    );
    expect(group?.items.map((i) => [i.readOnly, i.marker])).toEqual([
      [true, null],
      [true, null],
    ]);
  });
});

describe('emptyText', () => {
  it('says what is missing (stories 67, 68)', () => {
    expect(emptyText(false)).toBe('Nothing scheduled. Add a bill or income you expect.');
    expect(emptyText(true)).toBe('Nothing overdue.');
  });
});

describe('hasDueRows', () => {
  it('is true only when a row is due today or earlier (story 66)', () => {
    expect(hasDueRows(build([waiting('a', '2026-12-20')]))).toBe(false);
    expect(hasDueRows(build([waiting('a', '2026-12-12')]))).toBe(true);
    expect(hasDueRows(build([waiting('a', '2026-12-10')]))).toBe(true);
    expect(hasDueRows([])).toBe(false);
  });

  it('does not count a Balance Correction, which is listed read-only (#714)', () => {
    const correction = waiting('c', '2026-12-10', { kind: 'balance-correction' });
    const [group] = build([correction]);
    expect(group?.items[0]).toMatchObject({ readOnly: true, marker: "Can't be paid" });
    expect(hasDueRows(build([correction]))).toBe(false);
    expect(hasDueRows(build([correction, waiting('a', '2026-12-10')]))).toBe(true);
  });
});

describe('batch texts', () => {
  it('counts what was paid and what was not (stories 64, 65)', () => {
    expect(paidBatchText(1, 0)).toBe('Paid 1 entry.');
    expect(paidBatchText(3, 0)).toBe('Paid 3 entries.');
    expect(paidBatchText(2, 1)).toBe('Paid 2 entries. 1 could not be paid.');
  });

  it.each([
    [0, false, false, 'Paid 2 entries.'],
    [0, false, true, 'Paid 2 entries. Stopped early. Check what is still due.'],
    [0, true, false, 'Paid 2 entries. 1 more is still being saved.'],
    [0, true, true, 'Paid 2 entries. 1 more is still being saved. Check what is still due.'],
    [1, true, false, 'Paid 2 entries. 1 could not be paid. 1 more is still being saved.'],
  ])('says how a run stopped: %s not paid, kept %s, left %s', (notPaid, kept, left, text) => {
    expect(paidBatchText(2, notPaid, { kept, left })).toBe(text);
  });

  it('counts what was undone and why the rest was not (story 53)', () => {
    expect(undidText(4, [{ reason: 'changed', count: 1 }])).toBe('Undid 4. 1 changed since.');
    expect(undidText(2, [])).toBe('Undid 2.');
    expect(
      undidText(0, [
        { reason: 'account-closed', count: 1 },
        { reason: 'next-has-links', count: 2 },
      ]),
    ).toBe('Undid 0. 1 is on a closed account. 2 have attachments or need attention.');
    expect(undidText(0, [{ reason: 'account-closed', count: 3 }])).toBe(
      'Undid 0. 3 are on a closed account.',
    );
    expect(undidText(0, [{ reason: 'next-has-links', count: 1 }])).toBe(
      'Undid 0. 1 has attachments or needs attention.',
    );
  });

  it.each([
    [1, 0, 'Undid 2. 1 is still being saved. 1 changed since.'],
    [0, 1, 'Undid 2. 1 stays paid. 1 changed since.'],
    [2, 2, 'Undid 2. 2 are still being saved. 2 stay paid. 1 changed since.'],
  ])('says what an Undo left: %s kept, %s failed', (kept, failed, text) => {
    expect(undidText(2, [{ reason: 'changed', count: 1 }], { kept, failed })).toBe(text);
  });

  it('adds the loan payments a Pay all due Undo took back; a refused one changed since (rule 15)', () => {
    const batch = {
      undone: 3,
      refused: [
        { reason: 'account-closed' as const, count: 1 },
        { reason: 'changed' as const, count: 1 },
      ],
    };
    const total = withLoanUndos(batch, { undone: 1, refused: 2 });
    expect(undidText(total.undone, total.refused)).toBe(
      'Undid 4. 3 changed since. 1 is on a closed account.',
    );
    expect(withLoanUndos({ undone: 0, refused: [] }, { undone: 2, refused: 0 })).toEqual({
      undone: 2,
      refused: [],
    });
  });
});
