/**
 * #714: a waiting Balance Correction with a schedule can come back (a close and its Undo, Recently
 * Deleted, a Backup). Auto-pay must pay none of them.
 */
import {
  type AccountId,
  closePlanItems,
  DEFAULT_ACCOUNT_ID,
  planAccountClose,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { testAccount, wrapperFor } from '@/db/testing';

import { useCloseAccount, useUndoCloseAccount } from '../hooks/use-account-writes';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { listAccounts } from '../repositories/accounts-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { accountStatement } from '../testing/account-fixture';
import { binned, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { amountOf, bill, day } from './schedule-fixtures';

const TODAY = day('2026-12-10');

const correction = () =>
  bill('c1', '2026-12-10', {
    kind: 'balance-correction',
    categoryId: null,
    title: 'Balance correction',
    amount: amountOf(5000),
  });

const rows = (database: Database) =>
  database.client.query('SELECT id, account_id, status FROM entries ORDER BY id');

const WAITING = [{ id: 'c1', account_id: DEFAULT_ACCOUNT_ID, status: 'scheduled' }];

/** Every stored field but `updated_at`, which an Undo sets anew. */
const wholeRows = async (database: Database) =>
  (await database.client.query('SELECT * FROM entries ORDER BY id')).map((row) => ({
    ...(row as Record<string, unknown>),
    updated_at: null,
  }));

/** Switches Repeating Auto-pay on, runs it, and says that nothing was paid. */
async function autoPayPaysNothing(database: Database) {
  await database.tracker.write('setting:autoPay:repeating', [
    setAutoPaySettingStatement('repeating', true, utcMillis(1)),
  ]);
  const balance = () => getAccountBalanceOn(database.client, DEFAULT_ACCOUNT_ID, TODAY);
  const before = await balance();
  const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
  await act(() => result.current.mutateAsync({ today: TODAY }));
  expect(await balance()).toBe(before);
  expect(await rows(database)).toEqual(WAITING);
}

describe('a waiting Balance Correction that comes back (#714)', () => {
  it('can only be stopped by a close, and waits unpaid after its Undo', async () => {
    const database = await openBinDatabase();
    const other = testAccount({ id: 'acc-other' as AccountId, name: 'Other' });
    await database.tracker.write('entry:seed-rows', [
      accountStatement(other),
      createEntryStatement(correction()),
    ]);
    const accounts = await listAccounts(database.client);
    const account = accounts.find(({ id }) => id === DEFAULT_ACCOUNT_ID);
    if (account === undefined) throw new Error('no Cash Account');
    const items = closePlanItems(account, [correction()], accounts);
    expect(items.map(({ targets, choice }) => ({ targets, choice }))).toEqual([
      { targets: [], choice: { kind: 'stop' } },
    ]);
    const plan = planAccountClose(items, account.id);
    const wrapper = wrapperFor(database);
    const close = renderHook(() => useCloseAccount(), { wrapper });
    const undo = renderHook(() => useUndoCloseAccount(), { wrapper });

    const stored = await wholeRows(database);
    expect(stored).toMatchObject([
      { id: 'c1', schedule_kind: 'repeating', due_on: '2026-12-10', series_id: 'c1' },
    ]);

    const { groupId, before, previousPrimary } = await act(() =>
      close.result.current.mutateAsync({ account, primaryId: null, plan, viewedBookId: null }),
    );
    expect(await rows(database)).toEqual([]);
    await act(() =>
      undo.result.current.mutateAsync({
        accountId: account.id,
        previousPrimary,
        plan,
        groupId,
        before,
      }),
    );
    expect(await wholeRows(database)).toEqual(stored);

    await autoPayPaysNothing(database);
  });

  it('is not paid after a restore from Recently Deleted', async () => {
    const database = await openBinDatabase();
    const itemId = await binned(database, correction());
    const plan = await planRestoreItem(database.client, itemId, utcMillis(9000));
    await writeBin(database, plan.statements);

    await autoPayPaysNothing(database);
  });

  it('is not paid after a Backup restore', async () => {
    const source = await openBinDatabase();
    await source.tracker.write('entry:seed-rows', [createEntryStatement(correction())]);
    const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
    const database = await openBinDatabase();
    expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);

    await autoPayPaysNothing(database);
  });
});
