import { type AccountId, type CategoryId, DEFAULT_ACCOUNT_ID } from '@/domain';
import { seedSaved } from '@/test/seed-saved';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import type { SqlValue, Statement } from '../client/db-client';
import { useBulkEdit, useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { newQueryClient } from '../hooks/query-client';
import { queryKeys } from '../hooks/query-keys';
import {
  useBulkRemoveReads,
  useReadSelectionRows,
  useSelectionRows,
} from '../hooks/use-selection-rows';
import type { SelectionRow } from '../repositories/selection-rows';
import { saveKeys } from '../save/save-keys';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { failReads } from '../testing/fail-reads';
import { createHolds } from '../testing/holds';
import { wrapperFor } from '../testing/query-wrapper';
import { entrySeed } from '../testing/seeds';
import { entry, openDatabase, pair, selectionOf } from './bulk-writes-setup';

const FOOD = 'cat-groceries' as CategoryId;
const DINING = 'cat-dining' as CategoryId;

const titles = (rows: readonly SelectionRow[]) => rows.map((r) => r.entry.title);
const categories = (rows: readonly SelectionRow[]) => rows.map((r) => r.categoryName);

/** A database with Milk (`a1`), Bread (`a2`) and a Transfer `g`, and the app's query client. */
async function setup() {
  const database = await openDatabase();
  const write = (statements: readonly Statement[]) =>
    seedSaved(database.tracker.write(saveKeys.preference('seed'), statements));
  await write([
    ...categorySeed([
      testCategory({ id: FOOD, name: 'Food' }),
      testCategory({ id: DINING, name: 'Dining', sortOrder: 1 }),
    ]),
    ...entrySeed([
      entry('a1', { title: 'Milk' }),
      entry('a2', { title: 'Bread' }),
      ...pair('g', DEFAULT_ACCOUNT_ID, 'cash-too' as AccountId),
    ]),
  ]);
  const queryClient = newQueryClient();
  const wrapper = wrapperFor(database, queryClient);
  const rename = (id: string, title: string) =>
    write([{ sql: 'UPDATE entries SET title = ? WHERE id = ?', params: [title, id] }]);
  const remove = (id: string) => write([{ sql: 'DELETE FROM entries WHERE id = ?', params: [id] }]);
  return { database, queryClient, wrapper, rename, remove };
}

/** Watches the reads of the rows behind `keys` at the database client, and can hold their answers. */
async function watchReads(database: Awaited<ReturnType<typeof openDatabase>>, keys: string[]) {
  const query = database.client.query.bind(database.client);
  const sqls: string[] = [];
  database.client.query = (sql, params) => {
    sqls.push(sql);
    return query(sql, params);
  };
  await selectionOf(database, keys);
  const probe = [...sqls];
  const holds = createHolds<'rows'>();
  let made = 0;
  database.client.query = <Row extends Record<string, SqlValue>>(
    sql: string,
    params?: readonly SqlValue[],
  ) => {
    const answer = query<Row>(sql, params);
    if (!probe.includes(sql)) return answer;
    made += 1;
    const wait = holds.wait('rows');
    return wait === undefined ? answer : wait.then(() => answer);
  };
  return {
    sql: probe[0] ?? '',
    perRead: probe.length,
    count: () => made / probe.length,
    hold: () => holds.hold('rows'),
  };
}

async function cached(wrapper: ReturnType<typeof wrapperFor>, keys: string[]) {
  const hook = renderHook(() => ({ rows: useSelectionRows(keys), read: useReadSelectionRows() }), {
    wrapper,
  });
  await waitFor(() => {
    expect(hook.result.current.rows.data).toHaveLength(keys.length);
  });
  return hook;
}

describe('a press reads the ticked rows', () => {
  it('gets the new rows after a Save and after its Undo', async () => {
    const { database, wrapper } = await setup();
    const hook = await cached(wrapper, ['a1']);
    const edit = renderHook(() => ({ save: useBulkEdit(), undo: useUndoBulkEdit() }), { wrapper });
    const rows = await selectionOf(database, ['a1']);
    const pick = {
      action: 'category',
      categoryId: DINING,
      subcategoryId: null,
      pickedKind: 'expense',
    } as const;

    const saved = await act(() => edit.result.current.save.mutateAsync({ rows, pick }));
    expect(categories(await hook.result.current.read(['a1']))).toEqual(['Dining']);

    const token = saved.token;
    if (token === null) throw new Error('nothing was written');
    await act(() => edit.result.current.undo.mutateAsync(token));
    expect(categories(await hook.result.current.read(['a1']))).toEqual(['Food']);
  });

  it('gets the new rows after an invalidation, and even when the cached rows look fresh', async () => {
    const { queryClient, wrapper, rename } = await setup();
    const hook = await cached(wrapper, ['a1']);
    hook.unmount();
    const read = renderHook(() => useReadSelectionRows(), { wrapper }).result;

    await rename('a1', 'Oat milk');
    await queryClient.invalidateQueries({ queryKey: queryKeys.entries });
    expect(titles(await read.current(['a1']))).toEqual(['Oat milk']);

    await rename('a1', 'Soy milk');
    expect(titles(await read.current(['a1']))).toEqual(['Soy milk']);
  });

  it('joins a read under way: one database read, and both get its rows', async () => {
    const { database, wrapper } = await setup();
    const reads = await watchReads(database, ['a1']);
    const release = reads.hold();
    const hook = renderHook(
      () => ({ rows: useSelectionRows(['a1']), read: useReadSelectionRows() }),
      {
        wrapper,
      },
    );
    const pressed = hook.result.current.read(['a1']);
    release();

    expect(titles(await pressed)).toEqual(['Milk']);
    await waitFor(() => {
      expect(hook.result.current.rows.data).toHaveLength(1);
    });
    expect(titles(hook.result.current.rows.data ?? [])).toEqual(['Milk']);
    expect(reads.count()).toBe(1);
  });

  it('gets the rows of the new read when an invalidation restarts a refetch', async () => {
    const { database, queryClient, wrapper, rename } = await setup();
    const hook = await cached(wrapper, ['a1']);
    const reads = await watchReads(database, ['a1']);
    const releaseOld = reads.hold();
    const refresh = () => queryClient.invalidateQueries({ queryKey: queryKeys.entries });
    const first = refresh();
    await waitFor(() => {
      expect(reads.count()).toBe(1);
    });
    const pressed = hook.result.current.read(['a1']);

    await rename('a1', 'Oat milk');
    const releaseNew = reads.hold();
    const second = refresh();
    await waitFor(() => {
      expect(reads.count()).toBe(2);
    });
    releaseOld();
    releaseNew();

    expect(titles(await pressed)).toEqual(['Oat milk']);
    await act(() => Promise.all([first, second]));
  });

  it('answers with the rows asked for, when the ticks change while it waits', async () => {
    const { database, wrapper } = await setup();
    const reads = await watchReads(database, ['a1']);
    const hook = renderHook((keys: string[]) => useBulkRemoveReads(keys), {
      wrapper,
      initialProps: ['a1'],
    });
    await waitFor(() => {
      expect(hook.result.current.live).toHaveLength(1);
    });
    const release = reads.hold();
    const pressed = hook.result.current.readRows(['a1']);
    hook.rerender(['a2']);
    release();

    expect(titles(await pressed)).toEqual(['Milk']);
    await waitFor(() => {
      expect(titles(hook.result.current.live)).toEqual(['Bread']);
    });
  });

  it.each([
    ['with', true],
    ['without', false],
  ])('is told when the read fails, %s cached rows, and can press again', async (_, hasCache) => {
    const { database, wrapper } = await setup();
    const reads = await watchReads(database, ['a1']);
    if (hasCache) (await cached(wrapper, ['a1'])).unmount();
    const read = renderHook(() => useReadSelectionRows(), { wrapper }).result;
    const mend = failReads(database.client, reads.sql);

    await expect(read.current(['a1'])).rejects.toThrow('read failed');
    expect(titles(await read.current(['a1']))).toEqual(['Milk']);
    mend();
  });

  it('gets nothing for no ticks, both halves of a Transfer, and no row for a deleted Entry', async () => {
    const { wrapper, remove } = await setup();
    const read = renderHook(() => useReadSelectionRows(), { wrapper }).result;

    expect(await read.current([])).toEqual([]);
    const halves = await read.current(['transfer:g']);
    expect(halves.map((r) => r.entry.id)).toEqual(['g-out', 'g-in']);

    await remove('a2');
    expect(await read.current(['a2'])).toEqual([]);
  });

  it('works the same for "Remove from this Budget or Goal", and `live` follows the ticks', async () => {
    const { database, queryClient, wrapper, rename } = await setup();
    const hook = renderHook((keys: string[]) => useBulkRemoveReads(keys), {
      wrapper,
      initialProps: [] as string[],
    });
    expect(hook.result.current.live).toEqual([]);
    hook.rerender(['a1']);
    await waitFor(() => {
      expect(titles(hook.result.current.live)).toEqual(['Milk']);
    });

    await rename('a1', 'Oat milk');
    expect(titles(await hook.result.current.readRows(['a1']))).toEqual(['Oat milk']);
    await rename('a1', 'Soy milk');
    await act(() => queryClient.invalidateQueries({ queryKey: queryKeys.entries }));
    await waitFor(() => {
      expect(titles(hook.result.current.live)).toEqual(['Soy milk']);
    });

    failReads(database.client, 'FROM entries');
    await expect(hook.result.current.readRows(['a2'])).rejects.toThrow('read failed');
    expect(titles(await hook.result.current.readRows(['a2']))).toEqual(['Bread']);
  });
});
