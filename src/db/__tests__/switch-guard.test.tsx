/** #700: a switch to a Transfer writes all of its rows, or none, by what the Entry is when it lands. */
import { type AccountId, DEFAULT_ACCOUNT_ID, type EntryId } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { accountStatement, entrySeed, testAccount, testEntry, wrapperFor } from '@/db/testing';
import type { Statement } from '../client/db-client';
import { isSwitchNotMade } from '../hooks/write-switch';
import { type TransferWrite, useSaveTransfer } from '../hooks/use-transfer-writes';
import { saveKeys } from '../save/save-keys';
import { type Database, startDatabase } from '../startup/start-database';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

const entry = testEntry({ id: 'e' as EntryId, title: 'Rent' });
const half = (id: string, group: string, accountId: AccountId, into: boolean) =>
  testEntry({
    ...entry,
    id: id as EntryId,
    accountId,
    kind: 'transfer',
    direction: into ? 'inflow' : 'outflow',
    categoryId: null,
    transferGroup: group,
  });
const sav = 'sav' as AccountId;
const updated = half('e', 'now', DEFAULT_ACCOUNT_ID, false);
const next = [half('n-out', 'later', DEFAULT_ACCOUNT_ID, false), half('n-in', 'later', sav, true)];
const WRITE = {
  kind: 'convert',
  updated,
  created: half('new', 'now', sav, true),
  next,
  fields: ['kind', 'categoryId', 'transferGroup', 'status', 'scheduleKind', 'dueOn'],
} satisfies TransferWrite;

async function openDatabase(change?: Statement): Promise<Database> {
  const result = await startDatabase({
    checkSupport: () => Promise.resolve({ ok: true, value: true }),
    ownership: fixedOwnership(),
    openClient: createMemoryClient,
    requestPersistence: () => Promise.resolve(),
    storage: createMemoryStorage(),
    login: createFakeLoginPort(),
    drive: openFakeDrive,
  });
  if (result.kind !== 'ready') throw new Error('database did not start');
  await result.database.tracker.write(saveKeys.preference('seed'), [
    accountStatement(testAccount({ id: sav, name: 'Savings' })),
    ...entrySeed([entry]),
    ...(change === undefined ? [] : [change]),
  ]);
  return result.database;
}

async function save(database: Database, write: TransferWrite): Promise<unknown> {
  const { result } = renderHook(() => useSaveTransfer(), { wrapper: wrapperFor(database) });
  let failed: unknown = null;
  await act(() =>
    result.current.mutateAsync(write).catch((error: unknown) => {
      failed = error;
    }),
  );
  return failed;
}

const stored = async ({ client }: Database) =>
  (await client.query<{ id: string }>('SELECT id FROM entries ORDER BY id')).map((row) => row.id);

describe('a switch to a Transfer with a next one', () => {
  it('writes both halves and both next ones for a paid Entry', async () => {
    const database = await openDatabase();
    expect(await save(database, WRITE)).toBeNull();
    expect(await stored(database)).toEqual(['e', 'n-in', 'n-out', 'new']);
  });

  it('writes all of them for a switch that makes the Entry wait', async () => {
    const database = await openDatabase();
    const waits = {
      status: 'scheduled',
      scheduleKind: 'upcoming',
      dueOn: entry.occurredOn,
    } as const;
    const ahead = { ...WRITE, updated: { ...updated, ...waits }, next: [] };
    expect(await save(database, ahead)).toBeNull();
    expect(await stored(database)).toEqual(['e', 'new']);
  });

  it.each([
    [
      'unpaid',
      "UPDATE entries SET status = 'scheduled', schedule_kind = 'upcoming' WHERE id = 'e'",
      ['e'],
    ],
    ['deleted', "DELETE FROM entries WHERE id = 'e'", []],
  ])('adds no row, no next one either, for an Entry %s meanwhile', async (_how, sql, left) => {
    const database = await openDatabase({ sql });
    expect(isSwitchNotMade(await save(database, WRITE))).toBe(true);
    expect(await stored(database)).toEqual(left);
    const kinds = await database.client.query("SELECT kind FROM entries WHERE kind = 'transfer'");
    expect(kinds).toEqual([]);
  });

  it.each([
    ['keeps the tax of an Entry unpaid meanwhile', 'scheduled', true],
    ['clears the tax of a paid Entry', 'posted', false],
  ])('%s', async (_how, status, refused) => {
    const database = await openDatabase({
      sql: `UPDATE entries SET status = ?, schedule_kind = ?, tax_label = 'GST', tax_rate = '5',
        tax_amount = 24, tax_is_manual = 1 WHERE id = 'e'`,
      params: [status, refused ? 'upcoming' : null],
    });
    const tax = () =>
      database.client.query(
        "SELECT tax_rate_id, tax_label, tax_rate, tax_amount, tax_is_manual FROM entries WHERE id = 'e'",
      );
    const before = await tax();
    expect(before).toMatchObject([{ tax_label: 'GST', tax_amount: 24, tax_is_manual: 1 }]);
    expect(isSwitchNotMade(await save(database, WRITE))).toBe(refused);
    const cleared = { tax_rate_id: null, tax_label: null, tax_rate: null, tax_amount: null };
    expect(await tax()).toEqual(refused ? before : [{ ...cleared, tax_is_manual: 0 }]);
  });
});
