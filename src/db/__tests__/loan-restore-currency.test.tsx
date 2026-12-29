import {
  buildDeleteBundle,
  type CurrencyCode,
  type Entry,
  type EntryId,
  type Loan,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { useBulkDelete } from '../hooks/use-bulk-writes';
import { useCopyEntry } from '../hooks/use-copy-writes';
import { useDeleteEntry, useUndoGroup } from '../hooks/use-delete-writes';
import { useForgiveLoan, useLendMore } from '../hooks/use-forgive-respread';
import { usePayLoan } from '../hooks/use-loan-actions';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { useCreateLoan } from '../hooks/use-loan-writes';
import { useRestoreGroup, useRestoreItem, useRestoreLinkChoice } from '../hooks/use-restore-writes';
import { useSaveLoan } from '../hooks/use-save-loan';
import { ENTRY_SELECT } from '../repositories/entry-columns';
import { type EntryRow, rowToEntry } from '../repositories/entry-row';
import { getLoan } from '../repositories/loans-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { date, INSTALLMENTS, LOAN, TODAY } from './loan-action-setup';
import { lent, paid } from './undo-loan-setup';

const START = date('2026-12-01');
const EUR = 'EUR' as CurrencyCode;

async function openApp() {
  const client = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(client));
  const { result } = renderHook(
    () => ({
      create: useCreateLoan(),
      save: useSaveLoan(),
      pay: usePayLoan(),
      more: useLendMore(),
      forgive: useForgiveLoan(),
      addEntry: useCopyEntry(),
      deleteEntry: useDeleteEntry(),
      bulkDelete: useBulkDelete(),
      deleteLoan: useDeleteLoan(),
      undo: useUndoGroup(),
      undoDeleteLoan: useUndoDeleteLoan(),
      restoreItem: useRestoreItem(),
      restoreGroup: useRestoreGroup(),
      restoreBoth: useRestoreLinkChoice('loan', 'with'),
    }),
    { wrapper: wrapperFor(database) },
  );
  const loanRows = async (): Promise<Entry[]> => {
    const rows = await client.query<EntryRow>(
      `SELECT ${ENTRY_SELECT} FROM entries WHERE loan_id = ? ORDER BY occurred_on, id`,
      [LOAN],
    );
    return rows.flatMap((row) => rowToEntry(row) ?? []);
  };
  const binItem = async (id: string) => {
    const [item] = await client.query<{ id: string }>(
      'SELECT id FROM recently_deleted WHERE item_id = ?',
      [id],
    );
    if (item === undefined) throw new Error(`${id} is not in Recently Deleted`);
    return item.id;
  };
  return { client, database, hooks: result, loanRows, binItem };
}

type App = Awaited<ReturnType<typeof openApp>>;

const KINDS = ['payment', 'waiting Installment', 'forgiven row', 'lend more row'] as const;
type Kind = (typeof KINDS)[number];

/** Makes a Loan and the row of `kind` through the app's own writes; returns that row as stored. */
async function madeRow(app: App, kind: Kind): Promise<Entry> {
  const plan = kind === 'waiting Installment' ? INSTALLMENTS : {};
  // A No-account Loan needs a counted Category to be saved: one that the first start made.
  const [category] = await app.client.query<{ id: NonNullable<Loan['countedCategoryId']> }>(
    "SELECT id FROM categories WHERE kind = 'income' AND parent_id IS NULL LIMIT 1",
  );
  const loan = testLoan({ id: LOAN, ...plan, countedCategoryId: category?.id ?? null });
  await act(() => app.hooks.current.create.mutateAsync({ loan, startOn: START }));
  const before = new Set((await app.loanRows()).map((row) => row.id));
  const { pay, more, forgive } = app.hooks.current;
  const money = { loanId: LOAN, seen: null, date: TODAY, accountId: null };
  if (kind === 'waiting Installment') {
    const row = (await app.loanRows()).find((entry) => entry.status === 'scheduled');
    if (row === undefined) throw new Error('no waiting Installment');
    return row;
  }
  const done = await act((): Promise<{ kind: string }> => {
    if (kind === 'payment') {
      return pay.mutateAsync({ ...money, amount: 25000, today: TODAY, paying: null });
    }
    if (kind === 'lend more row') return more.mutateAsync({ ...money, amount: 20000 });
    // Nothing was paid yet, so all that was lent is left.
    const left = loan.principal;
    return forgive.mutateAsync({ loanId: LOAN, seen: null, date: TODAY, categoryId: null, left });
  });
  expect(done.kind).toBe('done');
  const row = (await app.loanRows()).find((entry) => !before.has(entry.id));
  if (row === undefined) throw new Error('nothing was recorded');
  return row;
}

/** Saves the Loan with `change`, after proving that the Loan form would not lock these fields. */
async function editLoan(app: App, change: Partial<Loan>) {
  const current = await getLoan(app.client, LOAN);
  if (current === null) throw new Error('no Loan');
  // What the form locks currency and side on (`loanLocks`): both zero, so it lets them change.
  expect([current.paymentsMade, current.otherRows]).toEqual([0, 0]);
  const loan = { ...current.loan, ...change };
  await act(() => app.hooks.current.save.mutateAsync({ loan, startOn: START }));
  expect((await getLoan(app.client, LOAN))?.loan).toMatchObject(change);
}

const WAYS = ['Undo', 'single Restore', 'bulk Restore', 'Restore both'] as const;
type Way = (typeof WAYS)[number];

const GROCERIES = 'groceries' as EntryId;

/** Deletes `row` the way that `way` takes back; returns the delete's group. */
async function deleteRow(app: App, row: Entry, way: Way): Promise<string> {
  const { deleteEntry, bulkDelete, addEntry } = app.hooks.current;
  // Bulk Delete skips a waiting Installment (#384), so its group comes from the single delete.
  if (way !== 'bulk Restore' || row.status === 'scheduled') {
    return act(() => deleteEntry.mutateAsync({ entry: row, categoryName: null }));
  }
  await act(() => addEntry.mutateAsync(testEntry({ id: GROCERIES })));
  const rows = await getSelectionRows(app.client, [row.id, GROCERIES]);
  const result = await act(() => bulkDelete.mutateAsync({ rows }));
  expect(result.done.entries).toBe(2);
  if (result.groupId === null) throw new Error('nothing was deleted');
  return result.groupId;
}

/** Brings the row back; the answer in one word, or the numbers of a bulk Restore. */
async function bringBack(app: App, row: Entry, way: Way, group: string): Promise<string> {
  const { undo, restoreItem, restoreGroup, restoreBoth, deleteLoan } = app.hooks.current;
  if (way === 'Undo') {
    return act(() =>
      undo.mutateAsync(group).then(
        () => 'back',
        () => 'refused',
      ),
    );
  }
  if (way === 'bulk Restore') {
    const { restored, kept } = await act(() => restoreGroup.mutateAsync(group));
    expect(restored + kept).toBe(row.status === 'scheduled' ? 1 : 2);
    return kept === 0 ? 'back' : 'refused';
  }
  const itemId = await app.binItem(row.id);
  if (way === 'Restore both') {
    const gone = await act(() => deleteLoan.mutateAsync({ loanId: LOAN }));
    expect(gone.kind).toBe('deleted');
  }
  const outcome = await act(() =>
    way === 'Restore both' ? restoreBoth.mutateAsync(itemId) : restoreItem.mutateAsync({ itemId }),
  );
  return outcome.kind === 'restored' ? 'back' : outcome.kind;
}

/** The whole chain: make the row, delete it, change the Loan, bring the row back. */
async function chain(kind: Kind, way: Way, change: Partial<Loan>) {
  const app = await openApp();
  const row = await madeRow(app, kind);
  const group = await deleteRow(app, row, way);
  await editLoan(app, change);
  const answer = await bringBack(app, row, way, group);
  const stored = (await app.loanRows()).find((entry) => entry.id === row.id);
  return {
    answer,
    stored: stored === undefined ? null : `${stored.currency} ${stored.direction}`,
  };
}

describe.each(KINDS)('a deleted %s of a Loan lent in CAD', (kind) => {
  const side = kind === 'lend more row' || kind === 'forgiven row' ? 'outflow' : 'inflow';

  it.each(WAYS)('does not come back by %s once the Loan is in EUR', async (way) => {
    expect(await chain(kind, way, { currency: EUR })).toEqual({ answer: 'refused', stored: null });
  });

  it.each(WAYS)('does not come back by %s once the Loan is borrowed', async (way) => {
    const result = await chain(kind, way, { direction: 'borrowed' });
    expect(result).toEqual({ answer: 'refused', stored: null });
  });

  it.each(WAYS)('comes back by %s when only the name changed', async (way) => {
    const result = await chain(kind, way, { name: 'Loan to Alex' });
    expect(result).toEqual({ answer: 'back', stored: `CAD ${side}` });
  });
});

describe('a Loan in Recently Deleted comes back whole with its own rows', () => {
  const BACK = ['Undo', 'single Restore', 'bulk Restore'] as const;

  async function loanBack(app: App, way: (typeof BACK)[number], group: string) {
    const { undoDeleteLoan, restoreItem, restoreGroup } = app.hooks.current;
    const itemId = await app.binItem(LOAN);
    if (way === 'Undo') await act(() => undoDeleteLoan.mutateAsync({ itemId }));
    else if (way === 'single Restore') {
      const outcome = await act(() => restoreItem.mutateAsync({ itemId }));
      expect(outcome).toEqual({ kind: 'restored' });
    } else {
      const result = await act(() => restoreGroup.mutateAsync(group));
      expect(result).toEqual({ restored: 1, kept: 0 });
    }
  }

  it.each(['Undo', 'single Restore'] as const)(
    'by %s, made and deleted in the app',
    async (way) => {
      const app = await openApp();
      await madeRow(app, 'waiting Installment');
      const before = (await app.loanRows()).map((row) => row.id);
      await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: LOAN }));
      expect(await app.loanRows()).toEqual([]);
      await loanBack(app, way, '');
      expect((await app.loanRows()).map((row) => row.id)).toEqual(before);
    },
  );

  // Mixed as an old Backup can bring it, so its item is written straight here.
  it.each(BACK)('by %s, also when its rows are mixed already', async (way) => {
    const app = await openApp();
    const loan = testLoan({ id: LOAN, currency: EUR });
    const entries = [
      lent('start', 100000, { currency: EUR }),
      lent('more', 20000, { direction: 'inflow' }),
      paid('pay', 25000),
      paid('side', 25000, { currency: EUR, direction: 'outflow' }),
      paid('wait', 25000, { status: 'scheduled', occurredOn: date('2027-01-10') }),
    ];
    const target = { type: 'loan' as const, loan, entries };
    const bundle = buildDeleteBundle([target], utcMillis(Date.now()), 'g-loan');
    await writeBin(app.database, deleteBundleStatements(bundle));
    await loanBack(app, way, 'g-loan');
    const facts = (rows: readonly Entry[]) =>
      rows.map((row) => `${row.id} ${row.currency} ${row.direction}`).sort();
    expect(facts(await app.loanRows())).toEqual(facts(entries));
  });
});
