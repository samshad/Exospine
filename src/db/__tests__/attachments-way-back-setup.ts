/** An app with Entries that carry Attachments, and every way a person deletes them. */
import {
  type AccountId,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  type EntryId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';

import { useBulkDelete } from '../hooks/use-bulk-writes';
import { useDeleteEntry, useDeleteTransfer, useUndoGroup } from '../hooks/use-delete-writes';
import { useDeleteGoal, useUndoDeleteGoal } from '../hooks/use-goal-delete';
import { useDeleteLoan, useUndoDeleteLoan } from '../hooks/use-loan-delete';
import {
  useDeleteForever,
  useEmptyRecentlyDeleted,
  useRestoreGroup,
  useRestoreItem,
} from '../hooks/use-restore-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { binEntry, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testTransfer } from '../testing/entry-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { wrapperFor } from '../testing/query-wrapper';
import { storedAttachment, testAttachment } from './helpers/attachments';

export const BANK = 'bank' as AccountId;

/** One Entry as the person knows it, and the ids of the Attachments it shows, oldest first. */
export interface Kept {
  readonly id: string;
  readonly amount: number;
  readonly accountId: Entry['accountId'];
  readonly occurredOn: string;
  readonly transferGroup: string | null;
  readonly shows: readonly string[];
}

const kept = (entry: Entry, shows: readonly string[]): Kept => ({
  id: entry.id,
  amount: entry.amount,
  accountId: entry.accountId,
  occurredOn: entry.occurredOn,
  transferGroup: entry.transferGroup,
  shows,
});

const money = (amount: number, occurredOn: string) => ({
  amount: amount as MinorUnits,
  occurredOn: occurredOn as CivilDate,
});

/** `at-b` is older than `at-a`, so the order by age is not the order by id. */
const FILES = {
  'at-b': { id: 'at-b', createdAt: utcMillis(1000), fileName: 'first.jpg' },
  'at-a': { id: 'at-a', createdAt: utcMillis(2000), fileName: 'second.jpg' },
  'at-c': { id: 'at-c', createdAt: utcMillis(3000), fileName: 'third.jpg' },
  'at-other': { id: 'at-other', createdAt: utcMillis(4000), fileName: 'other.jpg' },
} as const;

const attachment = (id: string, entryId: string) =>
  testAttachment({
    ...FILES[id as keyof typeof FILES],
    updatedAt: utcMillis(5000),
    driveFileId: `drive-file-${id}`,
    entryId: entryId as EntryId,
  });

const file = (id: keyof typeof FILES, entryId: string) => storedAttachment(attachment(id, entryId));

const one = binEntry('e1', money(4567, '2026-12-03'));
const third = binEntry('e3', money(999, '2026-12-04'));
/** The Entry that no way deletes. */
const other = binEntry('e2', money(3400, '2026-12-05'));
const halves = testTransfer('t', DEFAULT_ACCOUNT_ID, BANK, money(5000, '2026-12-07'));
const goal = testGoal();
const planned = binEntry('goal-row', {
  ...money(2500, '2027-01-20'),
  goalId: goal.id,
  status: 'scheduled',
  scheduleKind: 'upcoming',
  dueOn: '2027-01-20' as CivilDate,
});
const loan = testLoan({ startMode: 'account', accountId: DEFAULT_ACCOUNT_ID });
const start = loanRow('loan-start', loan.id, 'loan-principal', 100000);

export const OTHER_ENTRY = kept(other, ['at-other']);

async function openApp() {
  const client = await createMemoryClient();
  const database = await openBinDatabase(() => Promise.resolve(client));
  await writeBin(database, [
    accountStatement(testAccount({ id: BANK, name: 'Bank' })),
    createEntryStatement(other),
    file('at-other', other.id),
  ]);
  const { result } = renderHook(
    () => ({
      deleteEntry: useDeleteEntry(),
      deleteTransfer: useDeleteTransfer(),
      bulkDelete: useBulkDelete(),
      deleteGoal: useDeleteGoal(),
      deleteLoan: useDeleteLoan(),
      undo: useUndoGroup(),
      undoGoal: useUndoDeleteGoal(),
      undoLoan: useUndoDeleteLoan(),
      restoreItem: useRestoreItem(),
      restoreGroup: useRestoreGroup(),
      deleteForever: useDeleteForever(),
      emptyBin: useEmptyRecentlyDeleted(),
    }),
    { wrapper: wrapperFor(database) },
  );
  return { database, client, hooks: result };
}

export type App = Awaited<ReturnType<typeof openApp>>;

/** What a delete leaves to bring it back with: the press of Undo, and the group of the delete. */
export interface Deleted {
  readonly undo: () => Promise<unknown>;
  readonly groupId?: string;
}

export interface Way {
  readonly way: string;
  /** The Entries this way deletes. */
  readonly entries: readonly Kept[];
  readonly open: () => Promise<App>;
  readonly remove: (app: App) => Promise<Deleted>;
}

const openWith = (...statements: Parameters<typeof writeBin>[1]) => {
  return async () => {
    const app = await openApp();
    await writeBin(app.database, statements);
    return app;
  };
};

const group = (app: App, groupId: string): Deleted => ({
  groupId,
  undo: () => act(() => app.hooks.current.undo.mutateAsync(groupId)),
});

export const ONE_ENTRY: Way = {
  way: 'one Entry',
  entries: [kept(one, ['at-b', 'at-a'])],
  open: openWith(createEntryStatement(one), file('at-a', one.id), file('at-b', one.id)),
  remove: async (app) =>
    group(
      app,
      await act(() =>
        app.hooks.current.deleteEntry.mutateAsync({ entry: one, categoryName: null }),
      ),
    ),
};

export const TRANSFER: Way = {
  way: 'a Transfer with an Attachment on each half',
  entries: halves.map((half) => kept(half, ['at-b', 'at-a'])),
  open: openWith(
    ...halves.map(createEntryStatement),
    file('at-a', halves[1].id),
    file('at-b', halves[0].id),
  ),
  remove: async (app) =>
    group(
      app,
      await act(() =>
        app.hooks.current.deleteTransfer.mutateAsync({ halves, fromName: 'Cash', toName: 'Bank' }),
      ),
    ),
};

const BULK: Way = {
  way: 'several Entries in bulk',
  entries: [kept(one, ['at-b', 'at-a']), kept(third, ['at-c'])],
  open: openWith(
    createEntryStatement(one),
    createEntryStatement(third),
    file('at-a', one.id),
    file('at-b', one.id),
    file('at-c', third.id),
  ),
  remove: async (app) => {
    const rows = await getSelectionRows(app.client, [one.id, third.id]);
    const outcome = await act(() => app.hooks.current.bulkDelete.mutateAsync({ rows }));
    return group(app, outcome.groupId ?? '');
  },
};

const GOAL: Way = {
  way: 'a Goal with its Scheduled Entry',
  entries: [kept(planned, ['at-b', 'at-a'])],
  open: openWith(
    goalStatement(goal),
    createEntryStatement(planned),
    file('at-a', planned.id),
    file('at-b', planned.id),
  ),
  remove: async (app) => {
    const outcome = await act(() => app.hooks.current.deleteGoal.mutateAsync({ goalId: goal.id }));
    if (outcome.kind !== 'deleted') throw new Error(`Goal not deleted: ${outcome.kind}`);
    const { itemId } = outcome;
    return { undo: () => act(() => app.hooks.current.undoGoal.mutateAsync({ itemId })) };
  },
};

const LOAN_WAY: Way = {
  way: 'a Loan with its start Entry',
  entries: [kept(start, ['at-b', 'at-a'])],
  open: openWith(
    loanStatement(loan),
    createEntryStatement(start),
    file('at-a', start.id),
    file('at-b', start.id),
  ),
  remove: async (app) => {
    const outcome = await act(() => app.hooks.current.deleteLoan.mutateAsync({ loanId: loan.id }));
    if (outcome.kind !== 'deleted') throw new Error(`Loan not deleted: ${outcome.kind}`);
    const { itemId } = outcome;
    return { undo: () => act(() => app.hooks.current.undoLoan.mutateAsync({ itemId })) };
  },
};

export const WAYS: readonly Way[] = [ONE_ENTRY, TRANSFER, BULK, GOAL, LOAN_WAY];
