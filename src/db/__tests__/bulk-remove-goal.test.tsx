import { seedSaved } from '@/test/seed-saved';
import type { Entry, GoalId } from '@/domain';
import { DEFAULT_ACCOUNT_ID, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useBulkRemoveGoal } from '../hooks/use-bulk-remove-goal';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { type Database, startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
import { fixedOwnership } from '../testing/fake-tabs';
import { goalStatement, testGoal } from '../testing/goal-fixture';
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

const SAVINGS = testAccount({ name: 'Savings' });

async function seed(database: Database, entries: Entry[]) {
  const now = utcMillis(1000);
  const saved = await database.tracker.write('entry:seed', [
    {
      sql: `INSERT OR IGNORE INTO accounts (id, name, account_type, currency, is_default, created_at, updated_at)
        VALUES ('default', 'Cash', 'cash', 'CAD', 1, ?, ?)`,
      params: [now, now],
    },
    {
      sql: `INSERT INTO categories (id, name, kind, sort_order, created_at, updated_at)
        VALUES ('cat-groceries', 'Groceries', 'expense', 0, ?, ?)`,
      params: [now, now],
    },
    accountStatement(SAVINGS),
    ...entries.map(createEntryStatement),
  ]);
  expect(saved.saved).toBe(true);
}

const goalOf = async (database: Database, id: string) =>
  (await getEntry(database.client, id as Entry['id']))?.goalId;

describe('useBulkRemoveGoal (story 28, ADR 0019)', () => {
  it('clears goal_id on linked Entries, counts the others and leaves them alone', async () => {
    const database = await openDatabase();
    await seed(database, [
      entry('a', { goalId: 'g1' }),
      entry('b', { goalId: 'other' }),
      entry('c'),
    ]);
    const rows = await getSelectionRows(database.client, ['a', 'b', 'c']);
    const { result } = renderHook(() => useBulkRemoveGoal(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, goalId: 'g1' }));

    expect(outcome.removed).toBe(1);
    expect(outcome.notLinked).toBe(2);
    expect(await goalOf(database, 'a')).toBeNull();
    expect(await goalOf(database, 'b')).toBe('other');
  });

  it('clears both halves of a Transfer and counts it once', async () => {
    const database = await openDatabase();
    const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, SAVINGS.id, {
      goalId: 'g1',
      updatedAt: utcMillis(2000),
    });
    await seed(database, [out, into]);
    const rows = await getSelectionRows(database.client, ['transfer:tg']);
    const { result } = renderHook(() => useBulkRemoveGoal(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, goalId: 'g1' }));

    expect(outcome.removed).toBe(1);
    expect(outcome.token?.rows).toHaveLength(2);
    expect(await goalOf(database, out.id)).toBeNull();
    expect(await goalOf(database, into.id)).toBeNull();
  });

  it('counts a row changed since the selection and writes nothing for it', async () => {
    const database = await openDatabase();
    await seed(database, [entry('moved', { goalId: 'g1' })]);
    const rows = await getSelectionRows(database.client, ['moved']);
    await seedSaved(
      database.tracker.write('entry:edit', [
        { sql: "UPDATE entries SET updated_at = 3000 WHERE id = 'moved'", params: [] },
      ]),
    );
    const { result } = renderHook(() => useBulkRemoveGoal(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, goalId: 'g1' }));

    expect(outcome.token).toBeNull();
    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
    expect(await goalOf(database, 'moved')).toBe('g1');
  });

  it('counts a Transfer changed since the selection once', async () => {
    const database = await openDatabase();
    const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, SAVINGS.id, {
      goalId: 'g1',
      updatedAt: utcMillis(2000),
    });
    await seed(database, [out, into]);
    const rows = await getSelectionRows(database.client, ['transfer:tg']);
    await seedSaved(
      database.tracker.write('entry:edit', [
        { sql: "UPDATE entries SET updated_at = 3000 WHERE transfer_group = 'tg'", params: [] },
      ]),
    );
    const { result } = renderHook(() => useBulkRemoveGoal(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, goalId: 'g1' }));

    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
  });

  it('Undo puts goal_id back', async () => {
    const database = await openDatabase();
    await seed(database, [entry('a', { goalId: 'g1' })]);
    await seedSaved(
      database.tracker.write('goal:seed', [goalStatement(testGoal({ id: 'g1' as GoalId }))]),
    );
    const rows = await getSelectionRows(database.client, ['a']);
    const remove = renderHook(() => useBulkRemoveGoal(), { wrapper: wrapperFor(database) });
    const undo = renderHook(() => useUndoBulkEdit(), { wrapper: wrapperFor(database) });
    const outcome = await act(() => remove.result.current.mutateAsync({ rows, goalId: 'g1' }));
    if (outcome.token === null) throw new Error('nothing was written');
    const { token } = outcome;

    const undone = await act(() => undo.result.current.mutateAsync(token));

    expect(undone.restored).toBe(1);
    expect(await goalOf(database, 'a')).toBe('g1');
  });
});
