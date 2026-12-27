import {
  type AccountId,
  type Entry,
  type EntryId,
  type GoalId,
  type LoanId,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { Statement } from '../client/db-client';
import { RefusedWriteError } from '../client/refused-write-error';
import { useMergeAccounts } from '../hooks/use-account-merge';
import { useBulkEdit, useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useSaveEntry } from '../hooks/use-entries';
import { useDeleteGoal, useUndoDeleteGoal } from '../hooks/use-goal-delete';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { useRestoreItem } from '../hooks/use-restore-writes';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { listAccounts } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { RETRY_MS } from '../save/save-tracker';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';

const SOURCE = testAccount();
const OTHER = testAccount({ id: 'acc-other' as AccountId, name: 'Other' });
const groceries = (id: string) =>
  testEntry({ id: id as EntryId, accountId: SOURCE.id, title: 'Groceries' });

afterEach(() => {
  vi.useRealTimers();
});

/** The app with two live Accounts and `rows`; every press goes through the real hooks. */
async function openApp(...rows: Statement[]) {
  const storage = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(storage));
  await writeBin(database, [SOURCE, OTHER].map(accountStatement));
  if (rows.length > 0) await writeBin(database, rows);
  const { tracker } = database;
  const heard = vi.fn();
  tracker.onRefused(({ refusal }) => {
    heard(refusal);
  });
  const { result: hooks } = renderHook(
    () => ({
      merge: useMergeAccounts(),
      move: useBulkEdit(),
      undoMove: useUndoBulkEdit(),
      save: useSaveEntry(),
      deleteLoan: useDeleteLoan(),
      undoDeleteLoan: useUndoDeleteLoan(),
      deleteGoal: useDeleteGoal(),
      undoDeleteGoal: useUndoDeleteGoal(),
      restore: useRestoreItem(),
    }),
    { wrapper: wrapperFor(database) },
  );
  const works = storage.transaction.bind(storage);
  return {
    storage,
    tracker,
    hooks,
    /** What `onRefused` told: a change that waited and was refused later. */
    heard,
    merge: () => hooks.current.merge.mutateAsync({ source: SOURCE, target: OTHER }),
    /** Storage refuses these presses, so each is kept. */
    keep: async (...presses: (() => Promise<unknown>)[]) => {
      storage.transaction = () => Promise.reject(new Error('disk full'));
      for (const press of presses) await expect(act(press)).rejects.toThrow('Not saved yet');
      storage.transaction = works;
    },
    flush: () => act(() => tracker.flush()),
    entries: () => storage.query('SELECT id, account_id FROM entries ORDER BY id'),
    /** Every row that a refused write could have touched. */
    stored: () =>
      Promise.all(
        ['accounts', 'entries', 'loans', 'goals', 'recently_deleted', 'delete_markers'].map(
          (table) => storage.query(`SELECT * FROM ${table} ORDER BY 1, 2`),
        ),
      ),
  };
}

/** The write is refused by the check itself, not by some other failure; returns what it names. */
async function refusalOf(write: () => Promise<unknown>) {
  const error: unknown = await write().then(
    () => 'saved',
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(RefusedWriteError);
  return (error as RefusedWriteError).refused;
}

describe('after a merge took the Account away', () => {
  it.each(['pressed', 'kept'] as const)(
    'the Undo of a bulk move back to it, %s, is refused and the Entries stay',
    async (how) => {
      const app = await openApp(...['e1', 'e2'].map((id) => createEntryStatement(groceries(id))));
      const rows = await getSelectionRows(app.storage, ['e1', 'e2']);
      const { token } = await act(() =>
        app.hooks.current.move.mutateAsync({
          rows,
          pick: { action: 'account', accountId: OTHER.id, viewedBookId: null },
        }),
      );
      if (token === null) throw new Error('nothing moved');
      const moved = [
        { id: 'e1', account_id: OTHER.id },
        { id: 'e2', account_id: OTHER.id },
      ];
      expect(await app.entries()).toEqual(moved);
      const undo = () => app.hooks.current.undoMove.mutateAsync(token);

      if (how === 'pressed') {
        await act(() => app.merge());
        const refused = await act(() => refusalOf(undo));
        expect(refused).toMatchObject({ code: 'account-gone', others: 1 });
        expect(app.heard).not.toHaveBeenCalled();
      } else {
        await app.keep(() => app.merge(), undo);
        await app.flush();
        expect(app.heard.mock.calls).toEqual([
          [expect.objectContaining({ code: 'account-gone', others: 1 })],
        ]);
      }
      expect(await app.entries()).toEqual(moved);
      expect((await listAccounts(app.storage)).map(({ id }) => id)).not.toContain(SOURCE.id);
    },
  );

  it('a new Entry that waited is refused once, dropped and not tried again', async () => {
    const app = await openApp();
    vi.useFakeTimers({ now: Date.now() });
    await app.keep(() =>
      app.hooks.current.save.mutateAsync({
        entry: groceries('e1'),
        isNew: true,
        learned: null,
        next: [],
      }),
    );
    expect(app.tracker.getState().unsavedCount).toBe(1);
    const now = utcMillis(Date.now());
    await app.storage.transaction(await mergeAccountStatements(app.storage, SOURCE, OTHER, now));
    const before = await app.stored();
    const tries = vi.spyOn(app.storage, 'transaction');
    await app.flush();
    expect(tries).toHaveBeenCalledTimes(1);
    await act(() => vi.advanceTimersByTimeAsync(RETRY_MS * 3));

    expect(tries).toHaveBeenCalledTimes(1);
    expect(app.heard.mock.calls).toEqual([
      [
        {
          code: 'account-gone',
          item: expect.objectContaining({ type: 'entry', title: 'Groceries' }) as unknown,
          others: 0,
        },
      ],
    ]);
    expect(app.tracker.getState().unsavedCount).toBe(0);
    expect(await app.stored()).toEqual(before);
    expect(await app.entries()).toEqual([]);
  });

  const LOAN = testLoan({ id: 'loan-1' as LoanId, accountId: SOURCE.id });
  const GOAL = testGoal({ id: 'goal-1' as GoalId });
  const planned: Entry = { ...groceries('planned'), status: 'scheduled', goalId: GOAL.id };

  it.each(['loan', 'goal'] as const)(
    'the Undo of a deleted %s that waited behind it is refused, and Restore brings it back',
    async (what) => {
      const app = await openApp(
        loanStatement(LOAN),
        goalStatement(GOAL),
        createEntryStatement(planned),
      );
      const { current } = app.hooks;
      const deleted = await act(() =>
        what === 'loan'
          ? current.deleteLoan.mutateAsync({ loanId: LOAN.id })
          : current.deleteGoal.mutateAsync({ goalId: GOAL.id }),
      );
      if (deleted.kind !== 'deleted') throw new Error('not deleted');
      const { itemId } = deleted;
      const live = () =>
        what === 'loan'
          ? app.storage.query('SELECT account_id FROM loans')
          : app.storage.query('SELECT account_id FROM entries WHERE goal_id IS NOT NULL');
      const bin = () =>
        app.storage.query<{ id: string; payload: string }>('SELECT * FROM recently_deleted');
      expect(await live()).toEqual([]);

      await app.keep(
        () => app.merge(),
        () =>
          (what === 'loan' ? current.undoDeleteLoan : current.undoDeleteGoal).mutateAsync({
            itemId,
          }),
      );
      await app.flush();
      expect(app.heard.mock.calls).toEqual([[expect.objectContaining({ code: 'account-gone' })]]);
      expect(await live()).toEqual([]);
      const items = await bin();
      expect(items.map(({ id }) => id)).toEqual([itemId]);
      expect(JSON.stringify(items)).toContain(OTHER.id);
      expect(JSON.stringify(items)).not.toContain(SOURCE.id);

      await act(() => app.hooks.current.restore.mutateAsync({ itemId }));
      expect(await live()).toEqual([{ account_id: OTHER.id }]);
      expect(await bin()).toEqual([]);
      expect(app.heard).toHaveBeenCalledTimes(1);
    },
  );
});
