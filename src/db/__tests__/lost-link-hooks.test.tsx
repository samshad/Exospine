// The results of the Restore and Undo hooks carry the lost links, and only when one was lost (#700).
import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';

import { buildDeleteBundle, type Entry, utcMillis } from '@/domain';

import { useRestoreGroup, useRestoreLinkChoice } from '../hooks/use-restore-writes';
import { deleteBudgetStatements } from '../repositories/budget-delete-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { deleteBundleStatements } from '../repositories/recently-deleted-repository';
import { binEntry, writeBin } from '../testing/bin-fixture';
import { budgetStatement, testBudget } from '../testing/budget-fixture';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { wrapperFor } from '../testing/query-wrapper';
import { BUDGET, GOAL } from './lost-link-setup';
import { waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();
const useExtraHooks = () => ({
  group: useRestoreGroup(),
  withBudget: useRestoreLinkChoice('budget', 'with'),
  withoutBudget: useRestoreLinkChoice('budget', 'without'),
});
let extra: { readonly current: ReturnType<typeof useExtraHooks> };
const budget = testBudget({ id: BUDGET, kind: 'manual' });

beforeEach(async () => {
  extra = renderHook(useExtraHooks, { wrapper: wrapperFor(env.database) }).result;
  await writeBin(env.database, [budgetStatement(budget), goalStatement(testGoal({ id: GOAL }))]);
});

const row = (id: string, over: Partial<Entry> = {}) =>
  binEntry(id, { goalId: GOAL, manualBudgetId: BUDGET, ...over });

/** Stores the rows and deletes them as the one action `g`. */
async function removed(rows: readonly Entry[]) {
  await writeBin(env.database, rows.map(createEntryStatement));
  const targets = rows.map((entry) => ({ type: 'entry' as const, entry, categoryName: null }));
  await writeBin(
    env.database,
    deleteBundleStatements(buildDeleteBundle(targets, utcMillis(5000), 'g')),
  );
}
const binBudget = () =>
  writeBin(
    env.database,
    deleteBudgetStatements(
      budget,
      [],
      { manualEntryIds: [], excludedEntryIds: [] },
      utcMillis(6000),
      'g2',
    ),
  );
const goalToEuro = () => writeBin(env.database, [{ sql: `UPDATE goals SET currency = 'EUR'` }]);
const budgetGone = () => writeBin(env.database, [{ sql: 'DELETE FROM budgets' }]);

const restoreOne = () => act(() => env.hooks.current.restore.mutateAsync({ itemId: 'g:e1' }));
const restoreAll = () => act(() => extra.current.group.mutateAsync('g'));
const undo = () => act(() => env.hooks.current.undo.mutateAsync('g'));
const both = () => act(() => extra.current.withBudget.mutateAsync('g:e1'));
const without = () => act(() => extra.current.withoutBudget.mutateAsync('g:e1'));

describe('a lost link is in the result', () => {
  it('of the single Restore', async () => {
    await removed([row('e1')]);
    await budgetGone();
    expect(await restoreOne()).toStrictEqual({ kind: 'restored', lost: { budget: 1, goal: 0 } });
  });

  it.each([
    ['Restore both', both],
    ['Restore without', without],
  ])('of %s, for the other link', async (_name, press) => {
    await removed([row('e1')]);
    await binBudget();
    await goalToEuro();
    expect(await press()).toStrictEqual({ kind: 'restored', lost: { budget: 0, goal: 1 } });
  });

  it('of Restore all, with the count of what came back', async () => {
    await removed([row('e1'), row('e2'), row('e3', { manualBudgetId: null })]);
    await budgetGone();
    await goalToEuro();
    expect(await restoreAll()).toStrictEqual({
      restored: 3,
      kept: 0,
      lost: { budget: 2, goal: 3 },
    });
  });

  it('of an Undo of several Entries', async () => {
    await removed([row('e1'), row('e2'), row('e3', { goalId: null, manualBudgetId: null })]);
    await binBudget();
    const done = await undo();
    expect(done).toMatchObject({ kind: 'done', lost: { budget: 2, goal: 0 } });
    expect(done.kind === 'done' ? done.guarded : []).toHaveLength(3);
  });
});

describe('without a loss there is no lost member', () => {
  it('in the single Restore', async () => {
    await removed([row('e1')]);
    expect(await restoreOne()).toStrictEqual({ kind: 'restored' });
  });

  it.each([
    ['Restore both', both],
    ['Restore without', without],
  ])('in %s', async (_name, press) => {
    await removed([row('e1')]);
    await binBudget();
    expect(await press()).toStrictEqual({ kind: 'restored' });
  });

  it('in Restore all', async () => {
    await removed([row('e1'), row('e2')]);
    expect(await restoreAll()).toStrictEqual({ restored: 2, kept: 0 });
  });

  it('in the Undo', async () => {
    await removed([row('e1'), row('e2')]);
    const done = await undo();
    expect(done.kind).toBe('done');
    expect(done).not.toHaveProperty('lost');
  });
});
