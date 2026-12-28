import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, DeleteTarget, GoalId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { entryTarget, itemRow, lunch, NOW, renderBin } from './helpers/bin-app';
import { startClock } from './helpers/schedule-app';

beforeEach(startClock);
afterEach(() => {
  vi.useRealTimers();
});

const goal = testGoal({ id: 'g1' as GoalId, name: 'Holiday' });
const goalTarget: DeleteTarget = { type: 'goal', goal, entries: [] };
const bid = 'bud' as BudgetId;
const budget = testBudget({ id: bid, name: 'Eating out', kind: 'manual' });
const budgetTarget: DeleteTarget = {
  type: 'budget',
  budget,
  limits: [],
  manualEntryIds: [],
  excludedEntryIds: [],
};
const burger = lunch('m1', { title: 'Burger', goalId: goal.id });
const GOAL_ONLY = [
  { group: 'e', at: NOW - 2000, targets: [entryTarget(burger)] },
  { group: 'g', at: NOW - 1000, targets: [goalTarget] },
];
const BOTH = [
  { group: 'e', at: NOW - 3000, targets: [entryTarget({ ...burger, manualBudgetId: bid })] },
  { group: 'b', at: NOW - 2000, targets: [budgetTarget] },
  { group: 'g', at: NOW - 1000, targets: [goalTarget] },
];
const SEEDS = [goalStatement(goal), budgetStatement(budget)];
const ENTRY_LINK = "SELECT goal_id AS g, manual_budget_id AS m FROM entries WHERE id = 'm1'";
const TITLES = 'SELECT title FROM recently_deleted ORDER BY title';
const asked = () => screen.findByRole('dialog', { name: 'Goal is in Recently Deleted' });
const restore = async (user: ReturnType<typeof renderBin>['user'], title: string) => {
  await user.click(within(await itemRow(title)).getByRole('button', { name: 'Restore' }));
};

describe('Recently Deleted: a deleted Goal (story 47)', () => {
  it('shows the Goal badge and restores the Goal as "Goal restored"', async () => {
    const { user, rows } = renderBin(
      [{ group: 'g', at: NOW - 1000, targets: [goalTarget] }],
      SEEDS,
    );
    expect(within(await itemRow('Holiday')).getByText('Goal')).toBeVisible();
    await restore(user, 'Holiday');
    expect(await screen.findByText('Goal restored')).toBeVisible();
    expect(await rows("SELECT name FROM goals WHERE id = 'g1'")).toEqual([{ name: 'Holiday' }]);
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it('asks Restore both / Restore without goal, and Restore both brings the Goal back', async () => {
    const { user, rows } = renderBin(GOAL_ONLY, SEEDS);
    await restore(user, 'Burger');
    const dialog = await asked();
    expect(
      within(dialog).getByText(
        'Holiday is in Recently Deleted. Restore it too, or restore this entry without a goal.',
      ),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Restore both' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY_LINK)).toEqual([{ g: 'g1', m: null }]);
    expect(await rows("SELECT id FROM goals WHERE id = 'g1'")).toEqual([{ id: 'g1' }]);
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it('Restore without goal brings only the Entry, link cleared; the Goal stays in the bin', async () => {
    const { user, rows } = renderBin(GOAL_ONLY, SEEDS);
    await restore(user, 'Burger');
    await user.click(within(await asked()).getByRole('button', { name: 'Restore without goal' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY_LINK)).toEqual([{ g: null, m: null }]);
    expect(await rows(TITLES)).toEqual([{ title: 'Holiday' }]);
  });

  it('Cancel closes the Goal choice and restores nothing', async () => {
    const { user, rows } = renderBin(GOAL_ONLY, SEEDS);
    await restore(user, 'Burger');
    await user.click(within(await asked()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await rows(TITLES)).toEqual([{ title: 'Burger' }, { title: 'Holiday' }]);
  });
});

describe('Recently Deleted: Budget first, then Goal (B26)', () => {
  const budgetAsked = () => screen.findByRole('dialog', { name: 'Budget is in Recently Deleted' });

  it('Restore both, Restore both: the Budget dialog, then the Goal dialog, then the Entry with both', async () => {
    const { user, rows } = renderBin(BOTH, SEEDS);
    await restore(user, 'Burger');
    await user.click(within(await budgetAsked()).getByRole('button', { name: 'Restore both' }));
    await user.click(within(await asked()).getByRole('button', { name: 'Restore both' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY_LINK)).toEqual([{ g: 'g1', m: 'bud' }]);
    expect(await rows('SELECT id FROM recently_deleted')).toEqual([]);
  });

  it('Restore both, then Cancel: the Budget stays restored and the Entry stays in the bin', async () => {
    const { user, rows } = renderBin(BOTH, SEEDS);
    await restore(user, 'Burger');
    await user.click(within(await budgetAsked()).getByRole('button', { name: 'Restore both' }));
    await user.click(within(await asked()).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await rows("SELECT id FROM budgets WHERE id = 'bud'")).toEqual([{ id: 'bud' }]);
    expect(await rows(TITLES)).toEqual([{ title: 'Burger' }, { title: 'Holiday' }]);
    expect(await screen.findByRole('listitem', { name: 'Burger' })).toBeVisible();
    expect(screen.queryByRole('listitem', { name: 'Eating out' })).toBeNull();
  });

  it('Restore without budget, then Restore without goal: the Entry comes back with no links', async () => {
    const { user, rows } = renderBin(BOTH, SEEDS);
    await restore(user, 'Burger');
    await user.click(
      within(await budgetAsked()).getByRole('button', { name: 'Restore without budget' }),
    );
    await user.click(within(await asked()).getByRole('button', { name: 'Restore without goal' }));
    expect(await screen.findByText('Entry restored')).toBeVisible();
    expect(await rows(ENTRY_LINK)).toEqual([{ g: null, m: null }]);
    expect(await rows(TITLES)).toEqual([{ title: 'Eating out' }, { title: 'Holiday' }]);
  });
});
