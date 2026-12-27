import {
  DEFAULT_AUTO_PAY_SETTINGS,
  type Entry,
  planAutoPay,
  RESOLUTION_FIELDS,
  utcMillis,
} from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { Statement } from '../client/db-client';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { listAccounts } from '../repositories/accounts-repository';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { resolutionStatements, stampPlan } from '../repositories/schedule-statements';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { bill, day, eid } from './schedule-fixtures';

const TODAY = day('2026-12-10');
const NOW = utcMillis(50_000);

async function seeded(rows: readonly Entry[], switchOn = true): Promise<Database> {
  const database = await openBinDatabase();
  const statements: Statement[] = rows.map(createEntryStatement);
  if (switchOn) statements.push(setAutoPaySettingStatement('repeating', true, NOW));
  await database.tracker.write('entry:seed-rows', statements);
  return database;
}

const rows = async (database: Database) =>
  database.client.query<{ id: string; status: string; due_on: string | null }>(
    'SELECT id, status, due_on FROM entries ORDER BY due_on, id',
  );

describe('the auto-pay run (story 111)', () => {
  it('pays what is due once: a second run pays nothing again', async () => {
    const database = await seeded([bill('b1', '2026-12-05')]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const first = await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(first.paid).toBe(1);
    const second = await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(second.paid).toBe(0);
    expect((await rows(database)).map((row) => `${row.status} ${String(row.due_on)}`)).toEqual([
      'posted 2026-12-05',
      'scheduled 2027-01-05',
    ]);
  });

  it('pays once when two runs start together (two tabs)', async () => {
    const database = await seeded([bill('b1', '2026-12-05')]);
    const wrapper = wrapperFor(database);
    const one = renderHook(() => useAutoPayRun(), { wrapper });
    const two = renderHook(() => useAutoPayRun(), { wrapper });
    await act(() =>
      Promise.all([
        one.result.current.mutateAsync({ today: TODAY }),
        two.result.current.mutateAsync({ today: TODAY }),
      ]),
    );
    expect((await rows(database)).map((row) => `${row.status} ${String(row.due_on)}`)).toEqual([
      'posted 2026-12-05',
      'scheduled 2027-01-05',
    ]);
  });

  it('pays every missed month in one run and leaves the future one waiting', async () => {
    const database = await seeded([bill('b1', '2026-09-05')]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    const run = await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(run.paid).toBe(4);
    const stored = await rows(database);
    expect(stored.map((row) => `${row.status} ${String(row.due_on)}`)).toEqual([
      'posted 2026-09-05',
      'posted 2026-10-05',
      'posted 2026-11-05',
      'posted 2026-12-05',
      'scheduled 2027-01-05',
    ]);
  });

  it('writes nothing when no switch is on', async () => {
    const database = await seeded([bill('b1', '2026-12-05')], false);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    expect((await act(() => result.current.mutateAsync({ today: TODAY }))).paid).toBe(0);
    expect(await rows(database)).toEqual([{ id: 'b1', status: 'scheduled', due_on: '2026-12-05' }]);
  });

  it('leaves a row alone that changed since the read, with its next ones', async () => {
    const database = await seeded([bill('b1', '2026-10-05'), bill('c1', '2026-12-05')]);
    const waiting = await listWaitingEntries(database.client, {
      scope: { kind: 'all' },
      dueBy: TODAY,
      kinds: null,
      accountId: null,
    });
    let counter = 0;
    const { plans } = planAutoPay(waiting, {
      settings: { ...DEFAULT_AUTO_PAY_SETTINGS, repeating: true },
      today: TODAY,
      accounts: await listAccounts(database.client),
      books: [],
      categories: [],
      newId: () => eid(`n${String((counter += 1))}`),
      now: NOW,
    });
    // Another tab paid "b1" by hand after the read.
    await database.tracker.write('entry:other-tab', [
      {
        sql: "UPDATE entries SET status = 'posted', title = 'By hand' WHERE id = 'b1'",
        params: [],
      },
    ]);
    await database.tracker.write(
      'auto-pay:test',
      plans.flatMap((plan) => resolutionStatements(stampPlan(plan, NOW), RESOLUTION_FIELDS)),
    );
    expect(await getEntry(database.client, eid('b1'))).toMatchObject({
      status: 'posted',
      title: 'By hand',
      occurredOn: '2026-10-05',
    });
    const stored = await rows(database);
    // "b1" and everything its run would have made stay as the other tab left them; "c1" is paid.
    expect(stored.filter((row) => row.id.startsWith('n'))).toHaveLength(1);
    expect(stored.find((row) => row.id === 'c1')?.status).toBe('posted');
    expect(stored.filter((row) => row.status === 'scheduled').map((row) => row.due_on)).toEqual([
      '2027-01-05',
    ]);
  });
});
