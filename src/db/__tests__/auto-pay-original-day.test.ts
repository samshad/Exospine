import { DEFAULT_ACCOUNT_ID, type Entry, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import type { Statement } from '../client/db-client';
import { useAutoPayRun } from '../hooks/use-auto-pay-run';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { setAutoPaySettingStatement } from '../repositories/settings-repository';
import { buildBackupSnapshot } from '../snapshot/export-snapshot';
import { restoreBackupSnapshot } from '../snapshot/restore-snapshot';
import type { Database } from '../startup/start-database';
import { openBinDatabase } from '../testing/bin-fixture';
import { amountOf, bill, day } from './schedule-fixtures';

const TODAY = day('2026-12-03');
const DUE_DATES = ['2026-09-28', '2026-10-28', '2026-11-28'];
const DAY_OPENED = [TODAY, TODAY, TODAY];

/** A 15.00 monthly Subscription due on the 28th, last seen before 28 September. */
const streaming = (over: Partial<Entry> = {}) =>
  bill('s1', '2026-09-28', { scheduleKind: 'subscription', amount: amountOf(1500), ...over });

/** The stored "Mark as paid on original day" switch. */
const stored = (value: boolean) => setAutoPaySettingStatement('originalDay', value, utcMillis(1));

const write = (database: Database, statements: readonly Statement[]) =>
  database.tracker.write('entry:seed-rows', statements);

/** A Device with the Subscription waiting, over `statements`. */
async function seeded(statements: readonly Statement[] = []): Promise<Database> {
  const database = await openBinDatabase();
  await write(database, [createEntryStatement(streaming()), ...statements]);
  return database;
}

const paidDates = async (database: Database) =>
  (
    await database.client.query<{ occurred_on: string }>(
      "SELECT occurred_on FROM entries WHERE status = 'posted' ORDER BY occurred_on",
    )
  ).map((row) => row.occurred_on);

/** Opens the app on 3 December: one Auto-pay run, which pays the three charges. */
async function openApp(database: Database): Promise<void> {
  const { result } = renderHook(() => useAutoPayRun(), { wrapper: wrapperFor(database) });
  expect((await act(() => result.current.mutateAsync({ today: TODAY }))).paid).toBe(3);
}

const switchRows = (database: Database) =>
  database.client.query("SELECT key, value FROM synced_settings WHERE key = 'autoPayOriginalDay'");

/** A Backup of `source`, restored onto a Device that had stored `held`. */
async function restoredOnto(source: Database, held: boolean) {
  const file = await buildBackupSnapshot(source.client);
  const receiver = await openBinDatabase();
  await write(receiver, [stored(held)]);
  const rawText = JSON.stringify(file);
  expect((await restoreBackupSnapshot(receiver, { rawText })).ok).toBe(true);
  const inFile = file.data.synced_settings.filter((row) => row.key === 'autoPayOriginalDay');
  return { receiver, inFile };
}

describe('the date of an auto-paid Subscription (#703)', () => {
  it('is the day of each charge for a person who never touched the switch', async () => {
    const database = await seeded();
    await openApp(database);
    expect(await paidDates(database)).toEqual(DUE_DATES);
  });

  it('stays the day the app was opened for a person who turned the switch off', async () => {
    const database = await seeded([stored(false)]);
    await openApp(database);
    expect(await paidDates(database)).toEqual(DAY_OPENED);
  });

  it('is the day of each charge for a person who turned the switch on', async () => {
    const database = await seeded([stored(true)]);
    await openApp(database);
    expect(await paidDates(database)).toEqual(DUE_DATES);
  });

  it('is the day of each charge when the stored value cannot be read', async () => {
    const database = await seeded([
      {
        sql: `INSERT INTO synced_settings (key, value, updated_at)
          VALUES ('autoPayOriginalDay', 'FALSE', 1)`,
      },
    ]);
    await openApp(database);
    expect(await paidDates(database)).toEqual(DUE_DATES);
  });

  it('is the day of each charge after restoring a Backup that has no stored switch', async () => {
    const { receiver, inFile } = await restoredOnto(await seeded(), false);
    expect(inFile).toEqual([]);
    expect(await switchRows(receiver)).toEqual([]);
    await openApp(receiver);
    expect(await paidDates(receiver)).toEqual(DUE_DATES);
  });

  it.each([
    { value: false, held: true, dates: DAY_OPENED },
    { value: true, held: false, dates: DUE_DATES },
  ])('follows a restored Backup that stored the switch as $value', async (backup) => {
    const source = await seeded([stored(backup.value)]);
    const { receiver, inFile } = await restoredOnto(source, backup.held);
    expect(inFile).toEqual([expect.objectContaining({ value: String(backup.value) })]);
    expect(await switchRows(receiver)).toEqual([
      { key: 'autoPayOriginalDay', value: String(backup.value) },
    ]);
    await openApp(receiver);
    expect(await paidDates(receiver)).toEqual(backup.dates);
  });

  it('stores no switch and redates no Entry already paid', async () => {
    const paid = bill('p1', '2026-09-10', { status: 'posted', occurredOn: day('2026-09-12') });
    const database = await seeded([createEntryStatement(paid)]);
    await openApp(database);
    expect(await switchRows(database)).toEqual([]);
    expect(await paidDates(database)).toEqual(['2026-09-12', ...DUE_DATES]);
  });

  it('gives the balance the bank statement of 30 November shows, so a correction is not needed', async () => {
    const database = await seeded();
    await openApp(database);
    const balance = await getAccountBalanceOn(
      database.client,
      DEFAULT_ACCOUNT_ID,
      day('2026-11-30'),
    );
    expect(balance).toBe(-4500);
  });
});
