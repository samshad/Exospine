import {
  type AccountId,
  type BackupEntryRow,
  type CivilDate,
  type EntryId,
  type LoanId,
  type MinorUnits,
  type UtcMillis,
} from '@/domain';
import { renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import {
  forgetUploaded,
  markAutoPaid,
  readAutoMade,
  readMergeBase,
  readSeq,
} from '../repositories/sync-state-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import type { Database } from '../startup/start-database';
import { writeMerge } from '../sync/write-merge';
import { entrySeed, loanRow, loanStatement, testEntry, testLoan, wrapperFor } from '../testing';
import { EMPTY_DATA, planOf, setupSyncDb } from './sync-test-helpers';

let clients: DbClient[] = [];
afterEach(async () => {
  await Promise.all(clients.map((c) => c.close()));
  clients = [];
});

const setupDb = async () => {
  const { client, tracker } = await setupSyncDb(clients);
  await client.transaction([
    setAutoPaySettingStatement('upcoming', true, 10 as UtcMillis),
    setAutoPaySettingStatement('subscriptions', true, 10 as UtcMillis),
  ]);
  const database = { client, tracker, preferences: new Map() } as unknown as Database;
  return { client, tracker, database };
};

const billEntry = (id: string, updatedAt: number) =>
  testEntry({
    id: id as EntryId,
    status: 'scheduled',
    scheduleKind: 'subscription',
    dueOn: '2026-03-01' as CivilDate,
    occurredOn: '2026-03-01' as CivilDate,
    repeatEvery: 1,
    repeatUnit: 'monthly',
    seriesId: 's-1',
    seriesOn: '2026-03-01' as CivilDate,
    seriesDay: 1,
    createdAt: updatedAt as UtcMillis,
    updatedAt: updatedAt as UtcMillis,
  });

const inst = (id: string, loanId: LoanId, amount: number, dueOn: string) =>
  testEntry({
    id: id as EntryId,
    loanId,
    kind: 'loan-payment',
    direction: 'inflow',
    status: 'scheduled',
    scheduleKind: 'upcoming',
    amount: amount as MinorUnits,
    dueOn: dueOn as CivilDate,
    occurredOn: dueOn as CivilDate,
    accountId: 'default' as AccountId,
    createdAt: 1000 as UtcMillis,
    updatedAt: 1000 as UtcMillis,
  });

const readEntryRow = async (client: DbClient, id: string): Promise<BackupEntryRow> => {
  const snap = await buildBackupSnapshot(client);
  const row = snap.data.entries.find((e) => e.id === id);
  if (!row) throw new Error(`missing entry ${id}`);
  return row;
};

describe('auto mark lifecycle (§2, §5, §14, Boss-Man #10)', () => {
  it('marks Auto-pay paid + next rows as auto = 1, clears on person edit, and drops on forgetUploaded', async () => {
    const { client, database } = await setupDb();
    await client.transaction(entrySeed([billEntry('bill-1', 1000)]));

    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    expect((await result.current.mutateAsync({ today: '2026-03-05' as CivilDate })).paid).toBe(1);
    expect(await readAutoMade(client)).toEqual(new Set(['bill-1', 'bill-1_n1']));

    await client.transaction([
      {
        sql: `UPDATE entries SET title = 'Edited', updated_at = 5000 WHERE id = 'bill-1'`,
        params: [],
      },
    ]);
    expect(await readAutoMade(client)).toEqual(new Set(['bill-1_n1']));

    await client.transaction([forgetUploaded(await readSeq(client))]);
    expect((await readAutoMade(client)).size).toBe(0);
  });

  it('clears auto on merge when incoming wrote row OR has same updated_at, but keeps 1 for older unpaid bill', async () => {
    const { client, tracker, database } = await setupDb();
    await client.transaction(entrySeed([billEntry('bill-2', 1000)]));

    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await result.current.mutateAsync({ today: '2026-03-05' as CivilDate });
    expect(await readAutoMade(client)).toEqual(new Set(['bill-2', 'bill-2_n1']));

    const paidRow = await readEntryRow(client, 'bill-2');
    const nextRow = await readEntryRow(client, 'bill-2_n1');

    expect(
      await writeMerge(
        { tracker },
        {
          plan: planOf(),
          base: await readMergeBase(client),
          incoming: [
            { ...EMPTY_DATA, entries: [{ ...paidRow, status: 'scheduled', updated_at: 1000 }] },
          ],
          seen: [],
        },
      ),
    ).toBe('written');
    expect(await readAutoMade(client)).toEqual(new Set(['bill-2', 'bill-2_n1']));

    expect(
      await writeMerge(
        { tracker },
        {
          plan: planOf(),
          base: await readMergeBase(client),
          incoming: [{ ...EMPTY_DATA, entries: [paidRow] }],
          seen: [],
        },
      ),
    ).toBe('written');
    expect(await readAutoMade(client)).toEqual(new Set(['bill-2_n1']));

    expect(
      await writeMerge(
        { tracker },
        {
          plan: planOf({
            upserts: {
              ...EMPTY_DATA,
              entries: [{ ...nextRow, note: 'remote', updated_at: nextRow.updated_at + 10 }],
            },
          }),
          base: await readMergeBase(client),
          incoming: [],
          seen: [],
        },
      ),
    ).toBe('written');
    expect((await readAutoMade(client)).size).toBe(0);
  });

  it('marks Installment Auto-pay as auto = 1 ONLY when it changed no other Installment (autoFrom watermark)', async () => {
    const { client, database } = await setupDb();
    const l1 = 'loan-exact' as LoanId;
    const l2 = 'loan-adjust' as LoanId;
    const acc = 'default' as AccountId;
    const loanBase = {
      planKind: 'installments' as const,
      intervalCount: 1,
      intervalUnit: 'monthly' as const,
      firstDueDate: '2026-03-01' as CivilDate,
      startMode: 'account' as const,
      accountId: acc,
    };

    await client.transaction([
      loanStatement(testLoan({ ...loanBase, id: l1, installmentCount: 1 })),
      loanStatement(
        testLoan({ ...loanBase, id: l2, principal: 60000 as MinorUnits, installmentCount: 2 }),
      ),
      ...entrySeed([
        loanRow('p-1', l1, 'loan-principal', 100000, {
          occurredOn: '2026-01-01' as CivilDate,
          accountId: acc,
        }),
        inst('inst-exact', l1, 100000, '2026-03-01'),
        loanRow('p-2', l2, 'loan-principal', 60000, {
          occurredOn: '2026-01-01' as CivilDate,
          accountId: acc,
        }),
        inst('inst-adj-1', l2, 60000, '2026-03-01'),
        inst('inst-adj-2', l2, 30000, '2026-04-01'),
      ]),
    ]);

    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    expect((await result.current.mutateAsync({ today: '2026-03-05' as CivilDate })).paid).toBe(2);
    expect(await client.query(`SELECT id FROM entries WHERE id = 'inst-adj-2'`)).toEqual([]);

    const autoMade = await readAutoMade(client);
    expect(autoMade.has('inst-exact_p')).toBe(true);
    expect(autoMade.has('inst-adj-1_p')).toBe(false);
  });

  it('never sets auto = 1 from a kept Auto-pay write after a person paid the bill or edited its next one', async () => {
    const { client } = await setupDb();
    const plannedPaid = testEntry({
      id: 'bill-3' as EntryId,
      createdAt: 1000 as UtcMillis,
      updatedAt: 1001 as UtcMillis,
    });
    await client.transaction(
      entrySeed([
        testEntry({
          id: 'bill-3' as EntryId,
          accountId: 'default' as AccountId,
          createdAt: 1000 as UtcMillis,
          updatedAt: 5000 as UtcMillis,
        }),
      ]),
    );
    const kept = markAutoPaid(
      [
        {
          sql: `UPDATE entries SET status = 'posted', updated_at = 1001 WHERE id = 'bill-3' AND updated_at = 1000`,
          params: [],
        },
      ],
      [plannedPaid],
    );
    await client.transaction(kept);
    expect((await readAutoMade(client)).has('bill-3')).toBe(false);
  });
});
