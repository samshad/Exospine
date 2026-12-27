/** A Backup that holds a waiting loan principal or loan forgiveness row, which the app never makes (#700). */
import { planBatchPay, RESOLUTION_FIELDS, resolutionBlock, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { useResolve } from '../hooks/use-resolution-writes';
import { createEntryStatement } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { date, LOAN } from './loan-action-setup';
import { eid } from './schedule-fixtures';

const TODAY = date('2026-12-20');
const KINDS = ['loan-principal', 'loan-forgiveness'] as const;
type Kind = (typeof KINDS)[number];

/** A Loan of 1000.00 with a waiting row of 200.00 due 10 Dec, as a Restore leaves it. */
async function restored(kind: Kind): Promise<Database> {
  const source = await openBinDatabase();
  await writeBin(source, [
    loanStatement(testLoan()),
    createEntryStatement(loanRow('p1', LOAN, 'loan-principal', 100000)),
    createEntryStatement(
      loanRow('w1', LOAN, kind, 20000, {
        status: 'scheduled',
        scheduleKind: 'upcoming',
        occurredOn: date('2026-12-10'),
        dueOn: date('2026-12-10'),
        accountId: null,
      }),
    ),
    setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
  ]);
  const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
  const database = await openBinDatabase();
  expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
  return database;
}

const waitingOn = (database: Database) =>
  listWaitingEntries(database.client, {
    scope: { kind: 'all' },
    dueBy: TODAY,
    kinds: null,
    accountId: null,
  });

const state = async (database: Database) => {
  const loan = await getLoan(database.client, LOAN);
  const [row] = await database.client.query("SELECT status FROM entries WHERE id = 'w1'");
  return `${String(row?.status)}, started ${String(loan?.started)}, forgiven ${String(loan?.forgiven)}, left ${String(loan?.remaining)}`;
};
const UNTOUCHED = 'scheduled, started 100000, forgiven 0, left 100000';

describe.each(KINDS)('a waiting %s row from a Backup', (kind) => {
  it('comes in and does not count on the Loan', async () => {
    expect(await state(await restored(kind))).toBe(UNTOUCHED);
  });

  it('cannot be paid or skipped alone (Mark paid, Pay now, Skip)', async () => {
    const rows = await waitingOn(await restored(kind));
    expect(rows).toHaveLength(1);
    expect(resolutionBlock(rows, { accounts: [], books: [], categories: [] })).not.toBeNull();
  });

  it('is left alone by Pay all due', async () => {
    const database = await restored(kind);
    const { plans } = planBatchPay(await waitingOn(database), {
      accounts: [],
      books: [],
      categories: [],
      newId: () => eid('unused'),
      now: utcMillis(50_000),
      today: TODAY,
      kinds: ['upcoming'],
    });
    const { result } = renderHook(() => useResolve(), { wrapper: wrapperFor(database) });
    if (plans.length > 0) {
      await act(() => result.current.mutateAsync({ plans, fields: RESOLUTION_FIELDS }));
    }
    expect(await state(database)).toBe(UNTOUCHED);
  });

  it('is left alone by Auto-pay', async () => {
    const database = await restored(kind);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(await state(database)).toBe(UNTOUCHED);
  });
});
