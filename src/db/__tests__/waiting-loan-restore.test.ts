/** A waiting loan principal or forgiveness row back from Recently Deleted: as it was, still never paid (#700). */
import { utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { createEntryStatement } from '../repositories/entries-repository';
import { getLoan } from '../repositories/loans-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { binned, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { date, LOAN } from './loan-action-setup';

const waits = (day: string) =>
  ({
    status: 'scheduled',
    scheduleKind: 'upcoming',
    occurredOn: date(day),
    dueOn: date(day),
    accountId: null,
  }) as const;

/** Every stored field but `updated_at`, which a restore sets anew. */
const wholeRows = async (database: Database) =>
  (await database.client.query('SELECT * FROM entries ORDER BY id')).map((row) => ({
    ...(row as Record<string, unknown>),
    updated_at: null,
  }));

const amounts = async (database: Database) => {
  const loan = await getLoan(database.client, LOAN);
  return `started ${String(loan?.started)}, paid ${String(loan?.paid)}, forgiven ${String(loan?.forgiven)}, left ${String(loan?.remaining)}`;
};

it.each(['loan-principal', 'loan-forgiveness'] as const)(
  'a waiting %s row comes back as it was, moves no Installment and is not paid by Auto-pay',
  async (kind) => {
    const row = loanRow('w1', LOAN, kind, 20000, waits('2026-12-10'));
    const base = [
      loanStatement(testLoan()),
      createEntryStatement(loanRow('p1', LOAN, 'loan-principal', 100000)),
      ...['2027-01-10', '2027-02-10'].map((day, index) =>
        createEntryStatement(loanRow(`i${String(index)}`, LOAN, 'loan-payment', 50000, waits(day))),
      ),
      setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
    ];
    const never = await openBinDatabase();
    await writeBin(never, [...base, createEntryStatement(row)]);

    const database = await openBinDatabase();
    await writeBin(database, base);
    const itemId = await binned(database, row);
    const plan = await planRestoreItem(database.client, itemId, utcMillis(9000));
    await writeBin(database, plan.statements);
    expect(await wholeRows(database)).toEqual(await wholeRows(never));

    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ today: date('2026-12-20') }));
    expect(await wholeRows(database)).toEqual(await wholeRows(never));
    expect(await amounts(database)).toBe('started 100000, paid 0, forgiven 0, left 100000');
  },
);
