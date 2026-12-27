/** A waiting Entry stored without a Due date is due on its own date (`dueDateOf`, #696). */
import { ALL_BOOKS_SCOPE, type CurrencyCode, DEFAULT_ACCOUNT_ID, utcMillis } from '@/domain';
import { buildImportPlan, parseCsvText } from '@/domain/csv';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { buildCsvImportStatements } from '../repositories/csv-import-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { listWaitingEntries } from '../repositories/schedule-queries';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { bill, day } from './schedule-fixtures';

const TODAY = day('2026-12-10');

/** Imports a file with one waiting bill dated 5 December and no `due_date` column. */
async function imported(): Promise<Database> {
  const database = await openBinDatabase();
  const { client } = database;
  const table = parseCsvText(
    [
      'id,account,amount,currency,date,kind,direction,status,category_name,title,schedule_kind,repeat_every,repeat_unit',
      'rent,Cash,-40.00,CAD,2026-12-05,standard,outflow,scheduled,Housing,Rent,repeating,1,monthly',
    ].join('\n'),
  );
  if (!table.ok) throw new Error('the file could not be read');
  const plan = buildImportPlan({
    table: table.value,
    format: 'v1',
    existingBooks: await listBooks(client),
    existingAccounts: await listAccounts(client),
    existingCategories: await listCategories(client),
    existingEntryIds: new Set(),
    existingBudgets: [],
    existingGoals: [],
    mainCurrency: 'CAD' as CurrencyCode,
    now: utcMillis(9000),
    generateId: () => crypto.randomUUID(),
  });
  await writeBin(database, buildCsvImportStatements(plan, utcMillis(9000)));
  return database;
}

/** Restores a Backup that holds such a row. */
async function restored(): Promise<Database> {
  const source = await openBinDatabase();
  await writeBin(source, [createEntryStatement(bill('rent', '2026-12-05', { dueOn: null }))]);
  const rawText = JSON.stringify(await buildBackupSnapshot(source.client));
  const database = await openBinDatabase();
  expect((await restoreBackupSnapshot(database, { rawText })).ok).toBe(true);
  return database;
}

const rentRow = (database: Database) =>
  database.client.query("SELECT status, occurred_on, due_on FROM entries WHERE id = 'rent'");

const waitingBy = async (database: Database, dueBy: typeof TODAY | null) =>
  (
    await listWaitingEntries(database.client, {
      scope: ALL_BOOKS_SCOPE,
      dueBy,
      kinds: null,
      accountId: DEFAULT_ACCOUNT_ID,
    })
  ).map(({ id }) => id);

describe.each([
  ['a CSV file without due_date', imported],
  ['a Backup', restored],
])('a waiting bill dated 5 December from %s', (_, open) => {
  it('is stored without a Due date and is listed as waiting', async () => {
    const database = await open();
    expect(await rentRow(database)).toEqual([
      { status: 'scheduled', occurred_on: '2026-12-05', due_on: null },
    ]);
    expect(await waitingBy(database, null)).toEqual(['rent']);
  });

  it('is due on 10 December', async () => {
    expect(await waitingBy(await open(), TODAY)).toEqual(['rent']);
  });

  it('is not due the day before its date', async () => {
    expect(await waitingBy(await open(), day('2026-12-04'))).toEqual([]);
  });

  it('is paid by Auto-pay', async () => {
    const database = await open();
    await writeBin(database, [setAutoPaySettingStatement('repeating', true, utcMillis(1))]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(await rentRow(database)).toMatchObject([{ status: 'posted', due_on: '2026-12-05' }]);
  });

  it('keeps the Due date empty in a new Backup', async () => {
    const database = await open();
    const { data } = await buildBackupSnapshot(database.client);
    expect(data.entries).toMatchObject([{ id: 'rent', due_on: null }]);
  });
});

describe('a waiting Balance Correction without a Due date', () => {
  it('is never paid by Auto-pay (#714)', async () => {
    const database = await openBinDatabase();
    const correction = bill('rent', '2026-12-05', {
      kind: 'balance-correction',
      dueOn: null,
      scheduleKind: 'upcoming',
    });
    await writeBin(database, [
      createEntryStatement(correction),
      setAutoPaySettingStatement('upcoming', true, utcMillis(1)),
    ]);
    const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ today: TODAY }));
    expect(await rentRow(database)).toEqual([
      { status: 'scheduled', occurred_on: '2026-12-05', due_on: null },
    ]);
  });
});
