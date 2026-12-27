import { buildDeleteBundle, type Entry, type Loan, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';

import type { DbClient } from '../client/db-client';
import {
  type UndoCloseResult,
  useCloseAccount,
  useUndoCloseAccount,
} from '../hooks/use-account-writes';
import { useBulkDelete } from '../hooks/use-bulk-writes';
import { useDeleteBudget } from '../hooks/use-budget-writes';
import { useLendMore, useRespreadLoan } from '../hooks/use-forgive-respread';
import { usePayLoan, useUndoLoanAction } from '../hooks/use-loan-actions';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import { useArchiveLoan, useRestoreLoan } from '../hooks/use-loan-writes';
import { useDeleteEntry, useUndoGroup } from '../hooks/use-delete-writes';
import {
  type LateRestore,
  useDeleteForever,
  useRestoreGroup,
  useRestoreItem,
  useRestoreLinkChoice,
} from '../hooks/use-restore-writes';
import type { LateUndoGroup } from '../hooks/use-undo-group';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { LOST_KEY, UNSAVED_KEY } from '../save/save-tracker';
import type { TabOwnership } from '../tabs/tab-ownership';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { wrapperFor } from '../testing/query-wrapper';
import { LOAN } from './loan-action-setup';

export const paid = (id: string, cents: number, over: Partial<Entry> = {}) =>
  loanRow(id, LOAN, 'loan-payment', cents, { direction: 'inflow', ...over });
export const lent = (id: string, cents: number, over: Partial<Entry> = {}) =>
  loanRow(id, LOAN, 'loan-principal', cents, over);

/** The app with a Loan of 1,000.00, its start row and `rows`; every write goes through the real hooks. */
export async function openLoanApp(rows: readonly Entry[], loan: Partial<Loan> = {}) {
  const storage = await createMemoryClient();
  const counts = createMemoryStorage();
  let handOver = () => Promise.resolve();
  const ownership: TabOwnership = {
    ...fixedOwnership(),
    onYieldRequested: (handler) => {
      handOver = handler;
    },
  };
  let closed = false;
  // A closed tab writes no more, but the test still looks into the storage.
  const client: DbClient = {
    query: (sql, params) => storage.query(sql, params),
    transaction: (statements) =>
      closed ? Promise.reject(new Error('closed')) : storage.transaction(statements),
    close: () => {
      closed = true;
      return Promise.resolve();
    },
  };
  const database = await openBinDatabase(() => Promise.resolve(client), ownership, counts);
  const add = (...entries: Entry[]) => writeBin(database, entries.map(createEntryStatement));
  await writeBin(database, [loanStatement(testLoan({ id: LOAN, ...loan }))]);
  await add(lent('start', 100000), ...rows);

  const late: LateUndoGroup[] = [];
  const lateRestores: LateRestore<unknown, unknown>[] = [];
  const lateCloses: (UndoCloseResult | 'unchecked')[] = [];
  const wrapper = wrapperFor(database);
  const { result } = renderHook(
    () => ({
      pay: usePayLoan(),
      lendMore: useLendMore(),
      respread: useRespreadLoan(),
      undoAction: useUndoLoanAction(),
      undo: useUndoGroup((outcome) => late.push(outcome)),
      restoreAll: useRestoreGroup((outcome) => lateRestores.push(outcome)),
      restoreItem: useRestoreItem((outcome) => lateRestores.push(outcome)),
      bothLoan: useRestoreLinkChoice('loan', 'with'),
      withoutLoan: useRestoreLinkChoice('loan', 'without'),
      bothBudget: useRestoreLinkChoice('budget', 'with'),
      deleteBudget: useDeleteBudget(),
      deleteForever: useDeleteForever(),
      deleteLoan: useDeleteLoan(),
      undoDeleteLoan: useUndoDeleteLoan(),
      archive: useArchiveLoan(),
      restoreLoan: useRestoreLoan(),
      closeAccount: useCloseAccount(),
      undoClose: useUndoCloseAccount(
        (landed) => lateCloses.push(landed),
        () => lateCloses.push('unchecked'),
      ),
      deleteEntry: useDeleteEntry(),
      bulkDelete: useBulkDelete(),
    }),
    { wrapper },
  );

  /** Moves stored rows to Recently Deleted in one delete action, the group `group`. */
  const removeAs = (group: string, ...entries: Entry[]) => {
    const targets = entries.map((entry) => ({ type: 'entry' as const, entry, categoryName: null }));
    const bundle = buildDeleteBundle(targets, utcMillis(Date.now()), group);
    return writeBin(database, deleteBundleStatements(bundle));
  };
  const ids = async (sql: string) =>
    (await storage.query<{ id: string }>(sql)).map((row) => row.id);
  /** The Recently Deleted item of one deleted Entry, Loan or Budget. */
  const binItem = async (id: string) => {
    const [itemId] = await ids(`SELECT id FROM recently_deleted WHERE item_id = '${id}'`);
    if (itemId === undefined) throw new Error(`${id} is not in Recently Deleted`);
    return itemId;
  };
  /** The single Restore of one deleted item. */
  const restoreOne = async (id: string) => {
    const itemId = await binItem(id);
    return act(() => result.current.restoreItem.mutateAsync({ itemId }));
  };
  /** "Restore both": one deleted Entry with its deleted Loan or Budget. */
  const restoreBoth = async (link: 'loan' | 'budget', entryId: string) => {
    const itemId = await binItem(entryId);
    const { bothLoan, bothBudget } = result.current;
    return act(() => (link === 'loan' ? bothLoan : bothBudget).mutateAsync(itemId));
  };
  return {
    storage,
    tracker: database.tracker,
    hooks: result,
    /** For a second `renderHook` on the same database and the same cache. */
    wrapper,
    /** What `undo` told after its press had ended. */
    late,
    /** What the single Restore and "Restore all" told after their press had ended. */
    lateRestores,
    /** What the Undo of closing an Account told after its press had ended. */
    lateCloses,
    /** This tab's answer to "Use here" in another tab. */
    handOver: () => act(() => handOver()),
    /** How many changes the next start would say were lost. */
    countedUnsaved: () => Number(counts.get(UNSAVED_KEY)) + Number(counts.get(LOST_KEY)),
    add,
    removeAs,
    /** The delete that `undo` and `restoreAll` take back: the group `g`. */
    remove: (...entries: Entry[]) => removeAs('g', ...entries),
    undo: () => act(() => result.current.undo.mutateAsync('g')),
    restoreAll: () => act(() => result.current.restoreAll.mutateAsync('g')),
    binItem,
    restoreOne,
    restoreBoth,
    /** The Entry ids stored now, by id. */
    entries: () => ids('SELECT id FROM entries ORDER BY id'),
    /** The item ids in Recently Deleted, by id. */
    bin: () => ids('SELECT item_id AS id FROM recently_deleted ORDER BY item_id'),
    /** Every row an Undo could touch, to prove that nothing was written. */
    stored: () =>
      Promise.all(
        ['entries', 'loans', 'recently_deleted', 'delete_markers'].map((table) =>
          storage.query(`SELECT * FROM ${table} ORDER BY 1, 2`),
        ),
      ),
  };
}

export type LoanApp = Awaited<ReturnType<typeof openLoanApp>>;
