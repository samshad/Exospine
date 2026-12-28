import { useBudgets, useDeleteBudget, useUndoDeleteBudget } from '@/db/budgets';
import { entrySeed, testEntry, wrapperFor } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { openBinDatabase } from '@/db/testing/bin-fixture';
import type { AccountId, BudgetId, DeleteTarget, EntryId } from '@/domain';
import { act, renderHook, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { account, entryTarget, itemRow, NOW, renderBin } from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const bid = 'bud' as BudgetId;
const entry = (id: string, over = {}) => testEntry({ id: id as EntryId, ...over });
const budget = testBudget({ id: bid, name: 'Eating out', kind: 'manual' });
const target: DeleteTarget = {
  type: 'budget',
  budget,
  limits: [],
  manualEntryIds: ['m1'],
  excludedEntryIds: ['x1'],
};
const LINKS = 'SELECT id, manual_budget_id AS m, excluded_budget_ids AS x FROM entries ORDER BY id';

describe('Recently Deleted: a deleted Budget (stories 33, 35)', () => {
  it('shows the Budget badge and restores the Budget with its links as "Budget restored"', async () => {
    const { user, rows } = renderBin(
      [{ group: 'g', at: NOW - 1000, targets: [target] }],
      entrySeed([entry('m1'), entry('x1')]),
    );
    const row = await itemRow('Eating out');
    expect(within(row).getByText('Budget')).toBeVisible();

    await user.click(within(row).getByRole('button', { name: 'Restore' }));

    expect(await screen.findByText('Budget restored')).toBeVisible();
    await waitFor(async () => {
      expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
    });
    expect(await rows("SELECT name FROM budgets WHERE id = 'bud'")).toEqual([
      { name: 'Eating out' },
    ]);
    expect(await rows(LINKS)).toEqual([
      { id: 'm1', m: 'bud', x: '[]' },
      { id: 'x1', m: null, x: '["bud"]' },
    ]);
  });
});

const linked = entry('m1', { manualBudgetId: bid, title: 'Burger' });
const BUDGET_ONLY = [{ group: 'b', at: NOW - 1000, targets: [{ ...target, manualEntryIds: [] }] }];
const BOTH = [{ group: 'e', at: NOW - 2000, targets: [entryTarget(linked)] }, ...BUDGET_ONLY];
const ENTRY_LINK = "SELECT manual_budget_id AS m FROM entries WHERE id = 'm1'";

describe('Recently Deleted: Budget rows and the Budget choice (stories 88, 89, 90)', () => {
  it('shows the Budget row with its amount, neutral, and no account join (story 88)', async () => {
    const twoAccounts = { ...budget, accountIds: ['chq', 'vis'] as AccountId[] };
    renderBin(
      [{ group: 'b', at: NOW - 1000, targets: [{ ...target, budget: twoAccounts }] }],
      [account('vis', 'Visa')],
    );
    const row = await itemRow('Eating out');
    expect(within(row).getByText(/600\.00 CAD/)).toBeVisible();
    expect(row.textContent).not.toContain('\u2192');
    expect(row.textContent).not.toContain('Visa');
    expect(within(row).getByText(/600\.00 CAD/).className).toContain('text-foreground');
  });

  it('asks Restore both / Restore without budget, and Restore both brings the Budget back (story 89)', async () => {
    const { user, rows } = renderBin(BOTH);
    await user.click(within(await itemRow('Burger')).getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', { name: 'Budget is in Recently Deleted' });
    expect(
      within(dialog).getByText(
        'Eating out is in Recently Deleted. Restore it too, or restore this entry without a budget.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Restore both' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY_LINK)).toEqual([{ m: 'bud' }]);
    expect(await rows("SELECT id FROM budgets WHERE id = 'bud'")).toEqual([{ id: 'bud' }]);
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it('Cancel closes the Budget choice and restores nothing', async () => {
    const { user, rows } = renderBin(BOTH);
    await user.click(within(await itemRow('Burger')).getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', { name: 'Budget is in Recently Deleted' });
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await rows('SELECT title FROM recently_deleted ORDER BY title')).toEqual([
      { title: 'Burger' },
      { title: 'Eating out' },
    ]);
  });

  it('Restore without budget brings only the Entry, link cleared; the Budget stays in the bin (story 89)', async () => {
    const { user, rows } = renderBin(BOTH);
    await user.click(within(await itemRow('Burger')).getByRole('button', { name: 'Restore' }));
    const dialog = await screen.findByRole('dialog', { name: 'Budget is in Recently Deleted' });
    await user.click(within(dialog).getByRole('button', { name: 'Restore without budget' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY_LINK)).toEqual([{ m: null }]);
    expect(await rows('SELECT title FROM recently_deleted')).toEqual([{ title: 'Eating out' }]);
  });

  it('Delete forever on a Budget shows "Deleted forever: <name>" (story 90)', async () => {
    const { user, rows } = renderBin(BUDGET_ONLY);
    await user.click(
      within(await itemRow('Eating out')).getByRole('button', { name: 'Delete forever' }),
    );
    const confirm = await screen.findByRole('dialog', { name: 'Delete forever?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete forever' }));
    expect(await screen.findByText('Deleted forever: Eating out')).toBeVisible();
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });
});

describe('Budget delete hooks (stories 33, 35)', () => {
  it('delete clears the links and lists the Budget in the bin; Undo puts both back; a second delete is gone', async () => {
    const database = await openBinDatabase();
    await database.tracker.write('entry:seed-budget', [
      budgetStatement(budget),
      ...entrySeed([
        entry('m1', { manualBudgetId: bid }),
        entry('x1', { excludedBudgetIds: [bid] }),
      ]),
    ]);
    const { result } = renderHook(
      () => ({ list: useBudgets(), del: useDeleteBudget(), undo: useUndoDeleteBudget() }),
      { wrapper: wrapperFor(database) },
    );
    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(1);
    });

    const done = await act(() => result.current.del.mutateAsync({ budgetId: bid }));
    if (done.kind !== 'deleted') throw new Error('not deleted');
    await waitFor(() => {
      expect(result.current.list.data).toEqual([]);
    });
    expect(await database.client.query(LINKS)).toEqual([
      { id: 'm1', m: null, x: '[]' },
      { id: 'x1', m: null, x: '[]' },
    ]);

    await act(() => result.current.undo.mutateAsync({ itemId: done.itemId }));
    await waitFor(() => {
      expect(result.current.list.data).toHaveLength(1);
    });
    expect(await database.client.query(LINKS)).toEqual([
      { id: 'm1', m: 'bud', x: '[]' },
      { id: 'x1', m: null, x: '["bud"]' },
    ]);

    await act(() => result.current.del.mutateAsync({ budgetId: bid }));
    const again = await act(() => result.current.del.mutateAsync({ budgetId: bid }));
    expect(again).toEqual({ kind: 'gone' });
  });
});
