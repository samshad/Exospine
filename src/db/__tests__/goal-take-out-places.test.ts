/** #704, plan condition 4: what writes a linked Transfer keeps the take-out, and Saved with it. */
import {
  type AccountId,
  ALL_BOOKS_SCOPE,
  buildDeleteBundle,
  type CivilDate,
  duplicateTransfer,
  editTransfer,
  EMPTY_FILTER,
  type Entry,
  type EntryId,
  type GoalId,
  goalSaved,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useBulkRemoveGoal } from '../hooks/use-bulk-remove-goal';
import { useDeleteTransfer } from '../hooks/use-delete-writes';
import { useDeleteGoal, useUndoDeleteGoal } from '../hooks/use-goal-delete';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { mergeAccountStatements } from '../repositories/account-merge-statements';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { scopeOnlyContext } from '../repositories/entry-filter-sql';
import { listFilteredKeys } from '../repositories/filtered-entries';
import { goalSavedTotals } from '../repositories/goals-repository';
import {
  deleteBundleStatements,
  listAllBinItems,
} from '../repositories/recently-deleted-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { saveKeys } from '../save/save-keys';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';

const GOAL = testGoal({ id: 'g1' as GoalId });
const SAVINGS = testAccount({ id: 'savings' as AccountId, name: 'Savings' });
const CHEQUING = testAccount({ id: 'chequing' as AccountId, name: 'Chequing' });
const WALLET = testAccount({ id: 'wallet' as AccountId, name: 'Wallet' });
const amount = (n: number) => n as MinorUnits;
const shared = { goalId: 'g1', updatedAt: utcMillis(2000) };
const PUT_IN = testTransfer('in', CHEQUING.id, SAVINGS.id, { ...shared, amount: amount(5000) });
const TAKEN_OUT = testTransfer('back', SAVINGS.id, CHEQUING.id, {
  ...shared,
  goalTakesOut: true,
  amount: amount(500),
});
const [OUT, INTO] = TAKEN_OUT;

async function seeded(entries: readonly Entry[] = [...PUT_IN, ...TAKEN_OUT]): Promise<Database> {
  const database = await openBinDatabase();
  const seed = await database.tracker.write('entry:seed-goal', [
    accountStatement(SAVINGS),
    accountStatement(CHEQUING),
    accountStatement(WALLET),
    goalStatement(GOAL),
    ...entries.map(createEntryStatement),
  ]);
  expect(seed.saved).toBe(true);
  return database;
}

const saved = async (database: Database) => (await goalSavedTotals(database.client, GOAL)).saved;
const stored = async (database: Database, id: EntryId) => {
  const entry = await getEntry(database.client, id);
  return entry && { goalId: entry.goalId, goalTakesOut: entry.goalTakesOut };
};
const KEPT = { goalId: 'g1', goalTakesOut: true };

describe('a take-out, wherever a linked Transfer is written', () => {
  it('leaves the Goal by bulk "Remove from this goal", and Undo brings it back', async () => {
    const database = await seeded();
    const rows = await getSelectionRows(database.client, ['transfer:back']);
    const wrapper = wrapperFor(database);
    const remove = renderHook(() => useBulkRemoveGoal(), { wrapper }).result;
    const undo = renderHook(() => useUndoBulkEdit(), { wrapper }).result;

    const { token } = await act(() => remove.current.mutateAsync({ rows, goalId: 'g1' }));
    expect(await saved(database)).toBe(5000);
    if (!token) throw new Error('no Undo');
    await act(() => undo.current.mutateAsync(token));

    expect(await saved(database)).toBe(4500);
    expect(await stored(database, OUT.id)).toEqual(KEPT);
    expect(await stored(database, INTO.id)).toEqual(KEPT);
  });

  it('keeps its meaning through a Goal delete and its Undo', async () => {
    const database = await seeded();
    const wrapper = wrapperFor(database);
    const remove = renderHook(() => useDeleteGoal(), { wrapper }).result;
    const undo = renderHook(() => useUndoDeleteGoal(), { wrapper }).result;

    const deleted = await act(() => remove.current.mutateAsync({ goalId: GOAL.id }));
    const [item] = await listAllBinItems(database.client);
    expect(item).toBeDefined();
    if (deleted.kind !== 'deleted') throw new Error('not deleted');
    await act(() => undo.current.mutateAsync({ itemId: deleted.itemId }));

    expect(await saved(database)).toBe(4500);
    expect(await stored(database, OUT.id)).toEqual(KEPT);
  });

  it('counts again after both halves went to Recently Deleted and were restored', async () => {
    const database = await seeded();
    const wrapper = wrapperFor(database);
    const remove = renderHook(() => useDeleteTransfer(), { wrapper }).result;
    const restore = renderHook(() => useRestoreItem(), { wrapper }).result;

    await act(() =>
      remove.current.mutateAsync({ halves: TAKEN_OUT, fromName: 'Savings', toName: 'Chequing' }),
    );
    expect(await saved(database)).toBe(5000);
    const [item] = await listAllBinItems(database.client);
    if (!item) throw new Error('not binned');
    await act(() => restore.current.mutateAsync({ itemId: item.id }));

    expect(await saved(database)).toBe(4500);
    expect(await stored(database, OUT.id)).toEqual(KEPT);
    expect(await stored(database, INTO.id)).toEqual(KEPT);
  });

  it('is never left as one half: one half is refused a place in Recently Deleted', async () => {
    const database = await seeded(PUT_IN);
    await database.tracker.write('entry:pair', TAKEN_OUT.map(createEntryStatement));
    // `binned` writes the row again (ignored as a duplicate), then deletes it alone.
    const alone = buildDeleteBundle(
      [{ type: 'entry', entry: OUT, categoryName: null }],
      utcMillis(5000),
      'g-half',
    );
    const write = await database.tracker.write('entry:half', deleteBundleStatements(alone));
    expect(write.saved).toBe(false);
    expect(await listAllBinItems(database.client)).toEqual([]);
    expect(await saved(database)).toBe(4500);
  });

  it('keeps its meaning when one of its Accounts is merged into another', async () => {
    const database = await seeded();
    const built = await mergeAccountStatements(database.client, CHEQUING, WALLET, utcMillis(9000));
    if (!built.ok) throw new Error('the merge was refused');
    await database.tracker.write(saveKeys.accountMerge(CHEQUING.id), built.value);
    expect(await saved(database)).toBe(4500);
    expect(await stored(database, INTO.id)).toEqual(KEPT);
  });

  it('is found by the Goal filter as money put in is, and not by "No goal"', async () => {
    const database = await seeded();
    const ids = async (filter: Partial<typeof EMPTY_FILTER>) =>
      (
        await listFilteredKeys(
          database.client,
          { ...EMPTY_FILTER, ...filter },
          scopeOnlyContext(ALL_BOOKS_SCOPE),
        )
      ).map((match) => match.id);
    expect((await ids({ goalIds: [GOAL.id] })).sort()).toEqual([
      'back-in',
      'back-out',
      'in-in',
      'in-out',
    ]);
    expect(await ids({ noGoal: true })).toEqual([]);
  });

  it('is not carried to a duplicate, which counts for no Goal', () => {
    const draft = duplicateTransfer(TAKEN_OUT, [SAVINGS, CHEQUING], {
      today: '2026-12-26' as CivilDate,
      newId: 'copy' as EntryId,
      now: utcMillis(9000),
    });
    expect(draft.ok).toBe(true);
    expect(draft.ok && Object.keys(draft.value)).not.toContain('goalId');
    expect(draft.ok && Object.keys(draft.value)).not.toContain('goalTakesOut');
  });

  it('stays as the person set it when From and To change', () => {
    const edited = editTransfer(TAKEN_OUT, {
      id: OUT.id,
      pairId: INTO.id,
      group: 'back',
      from: CHEQUING,
      to: SAVINGS,
      amount: { amount: OUT.amount, currency: OUT.currency },
      occurredOn: OUT.occurredOn,
      timeOfDay: null,
      title: '',
      note: '',
      books: [],
      viewedBook: undefined,
      fromBookId: OUT.bookId,
      toBookId: INTO.bookId,
      now: utcMillis(9000),
    });
    if (!edited.ok) throw new Error(edited.error.join());
    expect(edited.value.map((half) => [half.accountId, half.goalTakesOut])).toEqual([
      [CHEQUING.id, true],
      [SAVINGS.id, true],
    ]);
    expect(goalSaved(GOAL, edited.value)).toBe(-500);
  });

  it('is summed the same from the stored rows', async () => {
    const database = await seeded();
    const rows = await Promise.all(
      [...PUT_IN, ...TAKEN_OUT].map((half) => getEntry(database.client, half.id)),
    );
    expect(
      goalSaved(
        GOAL,
        rows.flatMap((row) => row ?? []),
      ),
    ).toBe(4500);
  });
});
