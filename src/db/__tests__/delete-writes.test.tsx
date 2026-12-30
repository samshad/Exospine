import { seedSaved } from '@/test/seed-saved';
import { buildDeleteBundle, DEFAULT_ACCOUNT_ID, type Entry, utcMillis } from '@/domain';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useDeleteEntry, useDeleteTransfer, useUndoGroup } from '../hooks/use-delete-writes';
import { useRecentlyDeleted } from '../hooks/use-recently-deleted';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import {
  deleteBundleStatements,
  getBinItem,
  getGroupItems,
  listRecentlyDeleted,
} from '../repositories/recently-deleted-repository';
import { type Database, startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { createMemoryClient } from '../testing/memory-client';
import { createMemoryStorage } from '../testing/memory-storage';
import { openFakeDrive } from '@/db/testing/fake-drive';
import { createFakeLoginPort } from '@/db/testing/fake-login-port';

async function openDatabase(): Promise<Database> {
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
  return result.database;
}

const entry = (id: string, overrides: Partial<Entry> = {}): Entry =>
  testEntry({ id: id as Entry['id'], updatedAt: utcMillis(2000), ...overrides });

const BANK = testAccount({ name: 'Bank' });

const seed = async (database: Database, ...entries: Entry[]) => {
  const saved = await database.tracker.write('entry:seed', [
    accountStatement(testAccount({ id: DEFAULT_ACCOUNT_ID })),
    accountStatement(BANK),
    ...entries.map(createEntryStatement),
  ]);
  expect(saved.saved).toBe(true);
};

const markers = (database: Database) =>
  database.client.query<{ table_name: string; row_id: string; deleted_at: number }>(
    'SELECT table_name, row_id, deleted_at FROM delete_markers ORDER BY table_name, row_id',
  );

const transferHalves = (): [Entry, Entry] => [
  entry('out-1', { transferGroup: 'g-1', kind: 'transfer', direction: 'outflow' }),
  entry('in-1', {
    transferGroup: 'g-1',
    kind: 'transfer',
    direction: 'inflow',
    accountId: BANK.id,
  }),
];

describe('useDeleteEntry', () => {
  it('moves the Entry to the bin with one marker and resolves to the group id', async () => {
    const database = await openDatabase();
    const saved = entry('e1', { categoryId: null, title: '' });
    await seed(database, saved);
    const { result } = renderHook(() => useDeleteEntry(), { wrapper: wrapperFor(database) });

    const groupId = await act(() =>
      result.current.mutateAsync({ entry: saved, categoryName: null }),
    );

    expect(await getEntry(database.client, saved.id)).toBeNull();
    const items = await getGroupItems(database.client, groupId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      itemType: 'entry',
      title: 'No category',
      groupId,
      payload: { type: 'entry', entry: saved },
    });
    const stored = await markers(database);
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ table_name: 'entries', row_id: 'e1' });
    expect(stored[0]?.deleted_at).toBeGreaterThan(saved.updatedAt);
    expect(items[0]?.deletedAt).toBe(stored[0]?.deleted_at);
  });

  it('wins over a row stamped by a fast clock', async () => {
    const database = await openDatabase();
    const future = utcMillis(Date.now() + 10 * 60_000);
    const saved = entry('e1', { updatedAt: future });
    await seed(database, saved);
    const { result } = renderHook(() => useDeleteEntry(), { wrapper: wrapperFor(database) });
    await act(() => result.current.mutateAsync({ entry: saved, categoryName: 'Groceries' }));

    expect((await markers(database))[0]?.deleted_at).toBe(future + 1);
  });
});

describe('useDeleteTransfer', () => {
  it('moves both halves as one item with one marker each', async () => {
    const database = await openDatabase();
    const pair = transferHalves();
    await seed(database, ...pair);
    const { result } = renderHook(() => useDeleteTransfer(), { wrapper: wrapperFor(database) });

    const groupId = await act(() =>
      result.current.mutateAsync({ halves: pair, fromName: 'Cash', toName: 'Bank' }),
    );

    expect(await getEntry(database.client, pair[0].id)).toBeNull();
    expect(await getEntry(database.client, pair[1].id)).toBeNull();
    const items = await getGroupItems(database.client, groupId);
    expect(items).toHaveLength(1);
    expect(items[0]).toMatchObject({
      itemType: 'transfer',
      itemId: 'g-1',
      title: 'Cash → Bank',
      payload: { type: 'transfer', halves: pair },
    });
    expect((await markers(database)).map((m) => m.row_id)).toEqual(['in-1', 'out-1']);
  });

  it('deletes the one half that is left (missing-half Transfer)', async () => {
    const database = await openDatabase();
    const [out] = transferHalves();
    await seed(database, out);
    const { result } = renderHook(() => useDeleteTransfer(), { wrapper: wrapperFor(database) });

    const groupId = await act(() =>
      result.current.mutateAsync({ halves: [out], fromName: 'Cash', toName: 'Bank' }),
    );

    expect(await getEntry(database.client, out.id)).toBeNull();
    const [item] = await getGroupItems(database.client, groupId);
    expect(item?.payload).toEqual({ type: 'transfer', halves: [out] });
    expect(await markers(database)).toHaveLength(1);
  });
});

describe('useUndoGroup', () => {
  it('restores the whole group, stamped after its markers, and empties the bin', async () => {
    const database = await openDatabase();
    const future = utcMillis(Date.now() + 10 * 60_000);
    const pair: [Entry, Entry] = [
      { ...transferHalves()[0], updatedAt: future },
      transferHalves()[1],
    ];
    await seed(database, ...pair);
    const wrapper = wrapperFor(database);
    const del = renderHook(() => useDeleteTransfer(), { wrapper });
    const undo = renderHook(() => useUndoGroup(), { wrapper });
    const groupId = await act(() =>
      del.result.current.mutateAsync({ halves: pair, fromName: 'Cash', toName: 'Bank' }),
    );
    const latestMarker = Math.max(...(await markers(database)).map((m) => m.deleted_at));

    await act(() => undo.result.current.mutateAsync(groupId));

    const back = [
      await getEntry(database.client, pair[0].id),
      await getEntry(database.client, pair[1].id),
    ];
    expect(back[0]).toMatchObject({ ...pair[0], updatedAt: latestMarker + 1 });
    expect(back[1]?.updatedAt).toBeGreaterThanOrEqual(latestMarker + 1);
    expect(back[1]).toMatchObject({ ...pair[1], updatedAt: back[1]?.updatedAt });
    expect(await getGroupItems(database.client, groupId)).toEqual([]);
    const stored = await markers(database);
    expect(stored.filter((m) => m.table_name === 'recently_deleted')).toHaveLength(1);
    expect(stored.filter((m) => m.table_name === 'entries')).toHaveLength(2);
  });

  it('restores the items still in the bin when another is already gone', async () => {
    const database = await openDatabase();
    const one = entry('e1');
    const two = entry('e2');
    await seed(database, one, two);
    // Two items of one group, as bulk Delete (PR C) writes them.
    const bundle = buildDeleteBundle(
      [
        { type: 'entry', entry: one, categoryName: null },
        { type: 'entry', entry: two, categoryName: null },
      ],
      utcMillis(5000),
      'grp',
    );
    await seedSaved(database.tracker.write('entry:bulk', deleteBundleStatements(bundle)));
    await seedSaved(
      database.tracker.write('entry:drop', [
        { sql: 'DELETE FROM recently_deleted WHERE id = ?', params: ['grp:e2'] },
      ]),
    );
    const { result } = renderHook(() => useUndoGroup(), { wrapper: wrapperFor(database) });

    await act(() => result.current.mutateAsync('grp'));

    expect(await getEntry(database.client, one.id)).not.toBeNull();
    expect(await getEntry(database.client, two.id)).toBeNull();
  });

  it('rejects when nothing is left in the group', async () => {
    const database = await openDatabase();
    const { result } = renderHook(() => useUndoGroup(), { wrapper: wrapperFor(database) });

    await expect(act(() => result.current.mutateAsync('missing'))).rejects.toMatchObject({
      kind: 'storage',
    });
  });
});

describe('listRecentlyDeleted and useRecentlyDeleted', () => {
  it('lists newest first and hides items past the retention', async () => {
    const database = await openDatabase();
    const day = 86_400_000;
    const now = utcMillis(100 * day);
    const rows = [entry('old'), entry('mid'), entry('new')];
    await seed(database, ...rows);
    const times = [now - 31 * day, now - 10 * day, now - 1 * day];
    for (const [index, row] of rows.entries()) {
      const bundle = buildDeleteBundle(
        [{ type: 'entry', entry: row, categoryName: 'Food' }],
        utcMillis(times[index] ?? 0),
        `g${String(index)}`,
      );
      await seedSaved(database.tracker.write(`entry:${row.id}`, deleteBundleStatements(bundle)));
    }

    const listed = await listRecentlyDeleted(database.client, now, 30);
    expect(listed.map((item) => item.itemId)).toEqual(['new', 'mid']);
    expect((await listRecentlyDeleted(database.client, now, 7)).map((i) => i.itemId)).toEqual([
      'new',
    ]);
    expect((await getBinItem(database.client, 'g1:mid'))?.title).toBe('Food');
    expect(await getBinItem(database.client, 'nope')).toBeNull();

    const { result } = renderHook(() => useRecentlyDeleted(36500), {
      wrapper: wrapperFor(database),
    });
    await waitFor(() => {
      expect(result.current.data?.length).toBe(3);
    });
  });
});
