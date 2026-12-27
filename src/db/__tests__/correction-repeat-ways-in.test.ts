/** #714, ways 6 and 7: a CSV file and a Backup that carry a repeating Balance Correction. */
import {
  type BookId,
  type CurrencyCode,
  type Entry,
  type EntryId,
  HOME_BOOK_ID,
  utcMillis,
} from '@/domain';
import { buildImportPlan, detectCsvFormat, encodeEntriesCsv, parseCsvText } from '@/domain/csv';
import { describe, expect, it } from 'vitest';

import { testAccount } from '@/db/testing';

import { createEntryStatement } from '../repositories/entries-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import { openBinDatabase } from '../testing/bin-fixture';
import { amountOf, bill } from './schedule-fixtures';

const correction = (over: Partial<Entry> = {}) =>
  bill('c1', '2026-12-10', {
    kind: 'balance-correction',
    categoryId: null,
    title: 'Balance correction',
    amount: amountOf(5000),
    ...over,
  });

const REFUSED = "Row 2: A balance correction can't be scheduled";
const NOTE = 'Balance corrections will be imported without their schedule';

/** Imports the app's own export of `entries` into a device that holds `existing`. */
function importOf(
  entries: readonly Entry[],
  existing: readonly EntryId[] = [],
  account = testAccount(),
  book: Parameters<typeof encodeEntriesCsv>[0][number]['book'] = null,
) {
  const csv = encodeEntriesCsv(
    entries.map((entry) => ({ entry, account, category: null, subcategory: null, book })),
  );
  const result = parseCsvText(csv);
  if (!result.ok) throw new Error('unreadable');
  let seq = 0;
  return buildImportPlan({
    table: result.value,
    format: detectCsvFormat(result.value).format,
    existingBooks: [],
    existingAccounts: [testAccount()],
    existingCategories: [],
    existingEntryIds: new Set(existing),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: 'CAD' as CurrencyCode,
    now: utcMillis(9000),
    generateId: () => `gen-${String(++seq)}`,
  });
}

const newNames = () =>
  [
    { ...testAccount(), id: 'other' as never, name: 'Travel' },
    {
      id: 'b2' as BookId,
      name: 'Studio',
      kind: 'business' as const,
      colour: null,
      icon: null,
      sortOrder: 1,
      isDefault: false,
      isArchived: false,
    },
  ] as const;

describe('a CSV file whose correction row carries a schedule (#714)', () => {
  it('refuses a waiting one', () => {
    const plan = importOf([correction()]);
    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows).toEqual([REFUSED]);
    expect(plan.notes).not.toContain(NOTE);
  });

  it('refuses a waiting one with no schedule kind', () => {
    const plan = importOf([correction({ scheduleKind: null })]);
    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows).toEqual([REFUSED]);
  });

  it('creates no Account or Book for a refused row that alone names them', () => {
    const [account, book] = newNames();
    const over = { accountId: account.id, bookId: book.id };
    const paid = importOf([correction({ ...over, status: 'posted' })], [], account, book);
    expect([paid.accountsToCreate.length, paid.booksToCreate.length]).toEqual([1, 1]);
    const plan = importOf([correction(over)], [], account, book);
    expect(plan.accountsToCreate).toEqual([]);
    expect(plan.booksToCreate).toEqual([]);
    expect(plan.categoriesToCreate).toEqual([]);
    expect(plan.accountMappings).toEqual([]);
    expect(plan.skippedRows).toEqual([REFUSED]);
  });

  it('imports paid and skipped ones without the schedule, and says so once', () => {
    const plan = importOf([
      correction({ status: 'posted', seriesId: 's1', repeatEvery: 1, repeatUnit: 'monthly' }),
      correction({ id: 'c2' as EntryId, status: 'skipped' }),
    ]);
    expect(plan.skippedRows).toEqual([]);
    expect(
      plan.entriesToSave.map((e) => [e.kind, e.scheduleKind, e.dueOn, e.repeatEvery, e.seriesId]),
    ).toEqual([
      ['balance-correction', null, null, null, null],
      ['balance-correction', null, null, null, null],
    ]);
    expect(plan.notes.filter((note) => note === NOTE)).toHaveLength(1);
  });

  it('empties the repeat fields of a paid one that has nothing else, with no note', () => {
    const plan = importOf([
      correction({
        status: 'posted',
        scheduleKind: null,
        dueOn: null,
        seriesId: null,
        seriesDay: null,
        nextOccurrenceCreated: true,
        repeatEvery: 1,
        repeatUnit: 'monthly',
      }),
    ]);
    expect(plan.entriesToSave).toHaveLength(1);
    expect(plan.entriesToSave[0]).toMatchObject({
      amount: amountOf(5000),
      accountId: testAccount().id,
      scheduleKind: null,
      dueOn: null,
      repeatEvery: null,
      repeatUnit: null,
      repeatEndOn: null,
      seriesId: null,
      seriesOn: null,
      seriesDay: null,
      nextOccurrenceCreated: false,
    });
    expect(plan.notes).not.toContain(NOTE);
  });

  it('counts rows the device already has as present, waiting ones too', () => {
    const ids = ['c1', 'c2'] as EntryId[];
    const plan = importOf(
      [correction(), correction({ id: 'c2' as EntryId, status: 'posted' })],
      ids,
    );
    expect(plan.counts.alreadyPresent).toBe(2);
    expect(plan.entriesToSave).toEqual([]);
    expect(plan.skippedRows).toEqual([]);
    expect(plan.notes).not.toContain(NOTE);
  });

  it('keeps the Home Book of a correction that has no schedule', () => {
    // The fixture is a waiting bill, so every schedule field it sets is cleared here.
    const plain = correction({
      status: 'posted',
      scheduleKind: null,
      dueOn: null,
      repeatEvery: null,
      repeatUnit: null,
      seriesId: null,
      seriesDay: null,
    });
    const plan = importOf([{ ...plain, bookId: HOME_BOOK_ID }]);
    expect(plan.entriesToSave).toHaveLength(1);
    expect(plan.notes).not.toContain(NOTE);
  });
});

describe('a Backup of a waiting correction with a schedule (#714, record only)', () => {
  it('restores the row as it was stored', async () => {
    const source = await openBinDatabase();
    await source.tracker.write('entry:seed-rows', [createEntryStatement(correction())]);
    const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
    const receiver = await openBinDatabase();
    expect((await restoreBackupSnapshot(receiver, { rawText })).ok).toBe(true);
    expect(
      await receiver.client.query('SELECT kind, status, schedule_kind, due_on FROM entries'),
    ).toEqual([
      {
        kind: 'balance-correction',
        status: 'scheduled',
        schedule_kind: 'repeating',
        due_on: '2026-12-10',
      },
    ]);
  });
});
