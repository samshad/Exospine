/** What a payment, a delete and their Undo store for a row that had no Due date (#696). */
import { type Entry, planResolution, RESOLUTION_FIELDS, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useDeleteEntry, useUndoGroup } from '../hooks/use-delete-writes';
import { useResolve, useUndoResolution } from '../hooks/use-resolution-writes';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { day, eid, upcoming } from './schedule-fixtures';

async function seeded(over: Partial<Entry>) {
  const database = await openBinDatabase();
  await writeBin(database, [createEntryStatement(upcoming('rent', '2026-12-05', over))]);
  const read = await getEntry(database.client, eid('rent'));
  if (read === null) throw new Error('fixture');
  return { database, read, wrapper: wrapperFor(database) };
}

const stored = async (database: Database) =>
  (
    await database.client.query("SELECT status, occurred_on, due_on FROM entries WHERE id = 'rent'")
  ).at(0);

const resolution = (row: Entry, action: 'pay' | 'skip') =>
  planResolution([row], {
    action,
    paidOn: day('2026-12-10'),
    amount: null,
    fromNowOn: false,
    fallbackId: () => 'fb',
    stamp: 'now',
    now: utcMillis(50_000),
  });

describe.each([
  ['Mark paid', 'pay', 'posted', '2026-12-10'],
  ['Skip', 'skip', 'skipped', '2026-12-05'],
] as const)('%s from a list', (_, action, status, occurredOn) => {
  it('stores the date it was due on, and Undo keeps it', async () => {
    const { database, read, wrapper } = await seeded({ dueOn: null });
    const resolve = renderHook(() => useResolve(), { wrapper });
    const plans = [resolution(read, action)];
    const written = await act(() =>
      resolve.result.current.mutateAsync({ plans, fields: RESOLUTION_FIELDS }),
    );
    expect(await stored(database)).toEqual({
      status,
      occurred_on: occurredOn,
      due_on: '2026-12-05',
    });
    const undo = renderHook(() => useUndoResolution(), { wrapper });
    await act(() => undo.result.current.mutateAsync(written.undo));
    // Waiting again, with the Due date now filled.
    expect(await stored(database)).toEqual({
      status: 'scheduled',
      occurred_on: '2026-12-05',
      due_on: '2026-12-05',
    });
  });

  it('leaves a Due date other than the row date as it was', async () => {
    const { database, read, wrapper } = await seeded({ occurredOn: day('2026-12-02') });
    const resolve = renderHook(() => useResolve(), { wrapper });
    const plans = [resolution(read, action)];
    await act(() => resolve.result.current.mutateAsync({ plans, fields: RESOLUTION_FIELDS }));
    expect(await stored(database)).toMatchObject({ status, due_on: '2026-12-05' });
  });
});

describe('Delete and Undo', () => {
  it('deletes such a row and puts it back waiting, with the Due date now filled', async () => {
    const { database, read, wrapper } = await seeded({ dueOn: null });
    const del = renderHook(() => useDeleteEntry(), { wrapper });
    const undo = renderHook(() => useUndoGroup(), { wrapper });
    const groupId = await act(() =>
      del.result.current.mutateAsync({ entry: read, categoryName: null }),
    );
    expect(await stored(database)).toBeUndefined();
    await act(() => undo.result.current.mutateAsync(groupId));
    expect(await stored(database)).toEqual({
      status: 'scheduled',
      occurred_on: '2026-12-05',
      due_on: '2026-12-05',
    });
  });
});
