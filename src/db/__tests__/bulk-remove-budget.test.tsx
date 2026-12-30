import { seedSaved } from '@/test/seed-saved';
import { DEFAULT_ACCOUNT_ID, type Entry, EXCLUDED_BUDGETS_MAX, utcMillis } from '@/domain';
import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';

import { wrapperFor } from '@/db/testing';

import { withChanged } from '../hooks/bulk-support';
import { useUndoBulkEdit } from '../hooks/use-bulk-edit-writes';
import { useBulkRemoveBudget } from '../hooks/use-bulk-remove-budget';
import { createEntryStatement, getEntry } from '../repositories/entries-repository';
import { getSelectionRows } from '../repositories/selection-rows';
import { type Database, startDatabase } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testEntry, testTransfer } from '../testing/entry-fixture';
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

const SAVINGS = testAccount({ name: 'Savings' });

async function seed(database: Database, ...entries: Entry[]) {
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

const ids = (n: number) => Array.from({ length: n }, (_, i) => `b${String(i)}`);

describe('useBulkRemoveBudget (story 94)', () => {
  it('clears a Manual link, excludes an Automatic Entry, skips and counts the one at the cap', async () => {
    const database = await openDatabase();
    await seed(
      database,
      entry('manual', { manualBudgetId: 'trip' }),
      entry('auto', { excludedBudgetIds: ['x'] }),
      entry('full', { excludedBudgetIds: ids(EXCLUDED_BUDGETS_MAX) }),
    );
    const rows = await getSelectionRows(database.client, ['manual', 'auto', 'full']);
    const { result } = renderHook(() => useBulkRemoveBudget(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, budgetId: 'trip' }));

    expect(outcome.removed).toBe(2);
    expect(outcome.skipped).toEqual([{ reason: 'excluded-cap', count: 1 }]);
    const read = (id: string) => getEntry(database.client, id as Entry['id']);
    expect((await read('manual'))?.manualBudgetId).toBeNull();
    expect((await read('auto'))?.excludedBudgetIds).toEqual(['x', 'trip']);
    expect((await read('full'))?.excludedBudgetIds).toHaveLength(EXCLUDED_BUDGETS_MAX);
  });

  it('counts a row changed since the selection and writes nothing for it', async () => {
    const database = await openDatabase();
    await seed(database, entry('moved', { manualBudgetId: 'trip' }));
    const rows = await getSelectionRows(database.client, ['moved']);
    await seedSaved(
      database.tracker.write('entry:edit', [
        { sql: "UPDATE entries SET updated_at = 3000 WHERE id = 'moved'", params: [] },
      ]),
    );
    const { result } = renderHook(() => useBulkRemoveBudget(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, budgetId: 'trip' }));

    expect(outcome.token).toBeNull();
    expect(outcome.skipped).toEqual([{ reason: 'changed', count: 1 }]);
    expect((await getEntry(database.client, 'moved' as Entry['id']))?.manualBudgetId).toBe('trip');
  });

  it('counts a Transfer once, as the one row it is in the selection', async () => {
    const database = await openDatabase();
    const [out, into] = testTransfer('tg', DEFAULT_ACCOUNT_ID, SAVINGS.id, {
      updatedAt: utcMillis(2000),
    });
    await seed(database, out, into);
    const rows = await getSelectionRows(database.client, ['transfer:tg']);
    const { result } = renderHook(() => useBulkRemoveBudget(), { wrapper: wrapperFor(database) });

    const outcome = await act(() => result.current.mutateAsync({ rows, budgetId: 'trip' }));

    expect(outcome.removed).toBe(1);
    expect(outcome.token?.rows).toHaveLength(2);
  });

  it('Undo restores manual_budget_id and excluded_budget_ids', async () => {
    const database = await openDatabase();
    await seed(
      database,
      entry('manual', { manualBudgetId: 'trip' }),
      entry('auto', { excludedBudgetIds: ['x'] }),
    );
    const rows = await getSelectionRows(database.client, ['manual', 'auto']);
    const remove = renderHook(() => useBulkRemoveBudget(), { wrapper: wrapperFor(database) });
    const undo = renderHook(() => useUndoBulkEdit(), { wrapper: wrapperFor(database) });
    const outcome = await act(() => remove.result.current.mutateAsync({ rows, budgetId: 'trip' }));

    if (outcome.token === null) throw new Error('nothing was written');
    const { token } = outcome;
    const undone = await act(() => undo.result.current.mutateAsync(token));

    expect(undone.restored).toBe(2);
    const read = (id: string) => getEntry(database.client, id as Entry['id']);
    expect((await read('manual'))?.manualBudgetId).toBe('trip');
    expect((await read('auto'))?.excludedBudgetIds).toEqual(['x']);
  });
});

describe('withChanged', () => {
  it('lists the plan skips first, then the capped ones, then the changed rows', () => {
    const skipped = [
      { reason: 'excluded-cap', count: 2 },
      { reason: 'loan', count: 1 },
      { reason: 'closed', count: 4 },
    ] as const;
    expect(withChanged(skipped, 3).map((s) => s.reason)).toEqual([
      'closed',
      'loan',
      'excluded-cap',
      'changed',
    ]);
    expect(withChanged(skipped, 0).map((s) => s.reason)).toEqual([
      'closed',
      'loan',
      'excluded-cap',
    ]);
  });
});
