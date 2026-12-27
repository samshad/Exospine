import { type AccountId, type EntryId, type SavedReportId, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { vi } from 'vitest';

import { useReorderAccounts } from '../hooks/use-account-writes';
import { type LateMergeAccount, useMergeAccounts } from '../hooks/use-account-merge';
import { createSavedReportStatements } from '../repositories/saved-reports-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { createEntryStatement } from '../repositories/entries-repository';
import { wrapperFor } from '../testing/query-wrapper';
import { reportStateOf } from '../testing/saved-report-fixture';
import { from, open as openBase } from './category-merge-guard-setup';

export { budget, edited, from } from './category-merge-guard-setup';
const account = (id: string, name: string) =>
  testAccount({ id: id as AccountId, name, isDefault: false });
export const into = account('acc-into', 'Into');
export const third = account('acc-third', 'Third');

/** The Category setup, with an Entry and a Saved Report on the source Account. */
export async function open() {
  const app = await openBase();
  const { db, database } = app;
  await db.transaction([
    ...[into, third].map(accountStatement),
    createEntryStatement(testEntry({ id: 'e-from' as EntryId, accountId: from.id })),
    ...createSavedReportStatements(
      {
        id: 'r-acc' as SavedReportId,
        name: 'Accounts',
        state: reportStateOf({ accountIds: [from.id] }),
        sortOrder: 1,
        createdAt: utcMillis(1),
        updatedAt: utcMillis(1),
      },
      utcMillis(1),
    ),
  ]);
  const onLate = vi.fn<(late: LateMergeAccount) => void>();
  const { result, unmount } = renderHook(
    () => ({ merge: useMergeAccounts(onLate), reorder: useReorderAccounts() }),
    { wrapper: wrapperFor(database) },
  );
  /** As the screen does: a merge that failed is thrown. */
  const mergeAccounts = async () => {
    const done = await result.current.merge.mutateAsync({ source: from, target: into });
    if (done.kind === 'failed') throw done.error;
    return done;
  };
  /** Every row a merge may touch: equal before and after means nothing was done. */
  const snapshot = async () => {
    const rows: Record<string, unknown[]> = {};
    for (const table of [
      'accounts',
      'entries',
      'loans',
      'budgets',
      'saved_reports',
      'recently_deleted',
      'delete_markers',
      'device_preferences',
    ])
      rows[table] = await db.query(`SELECT * FROM ${table}`);
    return rows;
  };
  const accountIds = async () =>
    (await db.query<{ id: string }>('SELECT id FROM accounts')).map((row) => row.id);
  return {
    ...app,
    onLate,
    mergeAccounts,
    snapshot,
    accountIds,
    reorderAccounts: () => result.current.reorder,
    unmountAccounts: unmount,
    act,
  };
}
export type AccountApp = Awaited<ReturnType<typeof open>>;
