/** "Make it a tax payment" (#706) next to other changes: an import, a Merge, a moved Category or Budget. */
import {
  type AccountId,
  buildImportPlan,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type MinorUnits,
  parseCsvText,
  utcMillis,
} from '@/domain';
import { isRetryingSave } from '@/shared/lib/retrying-save';
import { act } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { buildCsvImportStatements } from '../repositories/csv-import-repository';
import { getEntry } from '../repositories/entries-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { accountMergeBatch } from './account-merge-batch';
import {
  type ConvertApp,
  converted,
  expense,
  FILING,
  openConvert,
  withoutStamp,
} from './tax-convert-setup';

const OTHER = testAccount({ id: 'other' as AccountId, name: 'Other', isDefault: false });
const SUB = testCategory({
  id: 'sub' as CategoryId,
  name: 'Office',
  kind: 'expense',
  parentId: 'food' as CategoryId,
});
const MANUAL = testBudget({ id: 'manual' as never, name: 'Manual', kind: 'manual' });
const AROUND = [accountStatement(OTHER), ...categorySeed([SUB]), budgetStatement(MANUAL)];

const FULL = expense({
  subcategoryId: SUB.id,
  manualBudgetId: MANUAL.id,
  excludedBudgetIds: ['budget-1'],
  equivalentAmount: 9000 as MinorUnits,
  equivalentCurrency: 'USD' as CurrencyCode,
  scheduleKind: 'upcoming',
  dueOn: '2026-04-30' as CivilDate,
  nextOccurrenceCreated: true,
  timeOfDay: 600,
  note: 'Q1',
});

async function make(app: ConvertApp, row: Entry) {
  const result = await act(() => app.make({ entry: row, filingId: FILING }));
  if (result.kind !== 'made') throw new Error('not made');
  return result.undo;
}

async function kept(write: () => Promise<unknown>) {
  const error: unknown = await act(() => write().catch((caught: unknown) => caught));
  if (!isRetryingSave(error)) throw new Error('not kept');
  return { settled: error.settled };
}

/** Another Account takes over all of `biz`, as the Merge itself writes it. */
async function merge(app: ConvertApp) {
  const accounts = await listAccounts(app.database.client);
  const from = accounts.find((one) => one.id === 'biz');
  if (from === undefined) throw new Error('no Account');
  await app.run("UPDATE accounts SET is_default = (id = 'other')");
  await app.works(
    await accountMergeBatch(app.database.client, from, OTHER, utcMillis(2_000_000_000_000)),
  );
}

describe('every link and date of an expense (#706)', () => {
  it('goes with the change and comes back with Undo', async () => {
    const app = await openConvert(FULL, AROUND);
    const before = await app.stored();
    const undo = await make(app, FULL);
    expect(withoutStamp(await app.stored())).toEqual(withoutStamp(converted(before)));
    await act(() => app.undo(undo));
    expect(withoutStamp(await app.stored())).toEqual(withoutStamp(before));
  });

  it('holds for a row that a real import wrote', async () => {
    const app = await openConvert();
    const { client } = app.database;
    const table = parseCsvText(
      [
        'id,account,amount,currency,title,note,date,time,kind,direction,status,category name,category_kind,book',
        'imp,Biz,-120.00,CAD,Tax office,ref 81,2026-04-28,09:30,standard,outflow,posted,Food,expense,Studio',
      ].join('\n'),
    );
    if (!table.ok) throw new Error('no table');
    const plan = buildImportPlan({
      table: table.value,
      format: 'v1',
      existingBooks: await listBooks(client),
      existingAccounts: await listAccounts(client),
      existingCategories: await listCategories(client),
      existingEntryIds: new Set(['exp']),
      existingBudgets: [],
      existingGoals: [],
      mainCurrency: 'CAD' as CurrencyCode,
      now: utcMillis(1),
      generateId: () => crypto.randomUUID(),
    });
    await app.works(buildCsvImportStatements(plan, utcMillis(1)));
    const read = async () => (await client.query("SELECT * FROM entries WHERE id = 'imp'"))[0];
    const row = await getEntry(client, 'imp' as EntryId);
    if (row === null) throw new Error('not imported');
    const before = await read();
    expect(before).toMatchObject({ amount: 12000, category_id: 'food', book_id: 'studio' });
    const undo = await make(app, row);
    expect(withoutStamp(await read())).toEqual(withoutStamp(converted(before)));
    await act(() => app.undo(undo));
    expect(withoutStamp(await read())).toEqual(withoutStamp(before));
  });
});

describe('a Merge of the Account while it waits (#706)', () => {
  it('stays, and the press is told that nothing was changed', async () => {
    const app = await openConvert(FULL, AROUND);
    app.refuse();
    const { settled } = await kept(() => app.make({ entry: FULL, filingId: FILING }));
    await merge(app);
    const merged = await app.stored();
    expect(merged).toMatchObject({ account_id: 'other', kind: 'standard' });
    await act(app.mend);
    await act(() => settled);
    expect(app.onLate.mock.calls[0]?.[0]).toEqual({ kind: 'changed' });
    expect(await app.stored()).toEqual(merged);
  });

  it('stays, and the Undo is told that nothing was changed', async () => {
    const app = await openConvert(FULL, AROUND);
    const undo = await make(app, FULL);
    app.refuse();
    const { settled } = await kept(() => app.undo(undo));
    await merge(app);
    const merged = await app.stored();
    expect(merged).toMatchObject({ account_id: 'other', kind: 'tax-settlement' });
    await act(app.mend);
    await act(() => settled);
    expect(app.onLate.mock.calls[0]?.[0]).toEqual({ kind: 'changed' });
    expect(await app.stored()).toEqual(merged);
  });
});

describe('Undo when a link no longer fits the expense (#706)', () => {
  const MOVED: [string, string][] = [
    ['the Category went under another', "UPDATE categories SET parent_id = 'x' WHERE id = 'food'"],
    ['the Category became income', "UPDATE categories SET kind = 'income' WHERE id = 'food'"],
    [
      'the Subcategory became a main one',
      "UPDATE categories SET parent_id = NULL WHERE id = 'sub'",
    ],
    ['the Budget became Automatic', "UPDATE budgets SET kind = 'automatic' WHERE id = 'manual'"],
    ['the Budget went to another Book', "UPDATE budgets SET book_id = 'b' WHERE id = 'manual'"],
    ['the Budget counts income', "UPDATE budgets SET side = 'income' WHERE id = 'manual'"],
    ['the Budget changed currency', "UPDATE budgets SET currency = 'USD' WHERE id = 'manual'"],
  ];

  it.each(MOVED)('is refused whole when %s, at the press', async (_, sql) => {
    const app = await openConvert(FULL, AROUND);
    const undo = await make(app, FULL);
    await app.run(sql);
    const before = await app.stored();
    await expect(act(() => app.undo(undo))).rejects.toMatchObject({ reason: 'link-gone' });
    expect(await app.stored()).toEqual(before);
  });

  it.each(MOVED)('writes nothing when %s before the retry', async (_, sql) => {
    const app = await openConvert(FULL, AROUND);
    const undo = await make(app, FULL);
    app.refuse();
    const { settled } = await kept(() => app.undo(undo));
    await app.run(sql);
    const before = await app.stored();
    await act(app.mend);
    await act(() => settled);
    expect(app.onLate.mock.calls[0]?.[0]).toEqual({ kind: 'changed' });
    expect(await app.stored()).toEqual(before);
  });

  it('still works after a new name, colour or limit', async () => {
    const app = await openConvert(FULL, AROUND);
    const before = await app.stored();
    const undo = await make(app, FULL);
    await app.run("UPDATE categories SET name = 'New', updated_at = updated_at + 1");
    await app.run('UPDATE budgets SET amount = 1, updated_at = updated_at + 1');
    await act(() => app.undo(undo));
    expect(withoutStamp(await app.stored())).toEqual(withoutStamp(before));
  });
});
