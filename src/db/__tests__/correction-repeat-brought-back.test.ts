/** #714, way 7, record only: what Restore and Undo bring back of a repeating Balance Correction. */
import { DEFAULT_ACCOUNT_ID, planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import type { Database } from '../startup/start-database';
import { binned, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { amountOf, bill, day, eid } from './schedule-fixtures';

const TODAY = day('2026-12-10');

const correction = () =>
  bill('c1', '2026-12-10', {
    kind: 'balance-correction',
    categoryId: null,
    title: 'Balance correction',
    amount: amountOf(5000),
  });

const WAITING_ROW = {
  id: 'c1',
  kind: 'balance-correction',
  status: 'scheduled',
  schedule_kind: 'repeating',
  due_on: '2026-12-10',
  series_id: 'c1',
  next_occurrence_created: 0,
};

const rows = (database: Database) =>
  database.client.query(
    `SELECT id, kind, status, schedule_kind, due_on, series_id, next_occurrence_created
     FROM entries ORDER BY due_on`,
  );

const balance = (database: Database) =>
  getAccountBalanceOn(database.client, DEFAULT_ACCOUNT_ID, TODAY);

describe('a waiting correction with a schedule comes back (#714, record only)', () => {
  it('from Recently Deleted as it was stored, and deleting it makes no other one', async () => {
    const database = await openBinDatabase();
    const itemId = await binned(database, correction());
    expect(await rows(database)).toEqual([]);

    const plan = await planRestoreItem(database.client, itemId, utcMillis(9000));
    await writeBin(database, plan.statements);

    expect(plan.outcome).toEqual({ kind: 'restored' });
    expect(await rows(database)).toEqual([WAITING_ROW]);
    expect(await balance(database)).toBe(0);
  });

  it('from Undo of a pay as it was stored, without the next one', async () => {
    const database = await openBinDatabase();
    await database.tracker.write('entry:seed-rows', [createEntryStatement(correction())]);
    const wrapper = wrapperFor(database);
    const resolve = renderHook(() => useResolve(), { wrapper });
    const undo = renderHook(() => useUndoResolution(), { wrapper });
    const plan = planResolution([correction()], {
      action: 'pay',
      paidOn: TODAY,
      amount: null,
      fromNowOn: false,
      nextIds: [eid('c2')],
      nextGroup: null,
      now: utcMillis(50_000),
    });
    const written = await act(() =>
      resolve.result.current.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }),
    );
    expect(await balance(database)).toBe(-5000);
    expect(await rows(database)).toHaveLength(2);

    const result = await act(() => undo.result.current.mutateAsync(written.undo));

    expect(result.refused).toEqual([]);
    expect(await rows(database)).toEqual([WAITING_ROW]);
    expect(await balance(database)).toBe(0);
  });
});
