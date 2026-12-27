/** A switch of Amount and Percent that is sent twice, held back, or finds its Budget changed (#700). */
import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BudgetId, CategoryId, MinorUnits } from '@/domain';
import { screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { openKeptApp } from './helpers/kept-app';

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true, toFake: ['Date'] });
});
afterEach(() => {
  vi.useRealTimers();
});

const IDS = ['x-a', 'x-b', 'x-c'] as CategoryId[];
const FAILED = "Couldn't change the limits. Nothing was changed.";
type Mode = 'fixed' | 'percentage';
const other = (mode: Mode): Mode => (mode === 'fixed' ? 'percentage' : 'fixed');
const RADIO = { fixed: 'Amount', percentage: 'Percent' } as const;
/** The same three limits of a Budget of 1,000.00, as amounts and as shares. */
const LIMITS = { fixed: [10000, 20000, 30000], percentage: [1000, 2000, 3000] };

async function openLimits(mode: Mode) {
  const budget = testBudget({
    id: 'b-1' as BudgetId,
    amount: 100000 as MinorUnits,
    includedCategoryIds: IDS,
    limitMode: mode,
  });
  const app = await openKeptApp('/plan/budgets/b-1/limits', [
    ...categorySeed(IDS.map((id) => testCategory({ id, name: `Zed ${id}` }))),
    budgetStatement(budget),
    ...IDS.map((id, at) => ({
      sql: `INSERT INTO budget_category_limits
        (budget_id, category_id, limit_amount, limit_share, updated_at) VALUES ('b-1', ?, ?, ?, 1)`,
      params: [
        id,
        mode === 'fixed' ? (LIMITS.fixed[at] ?? 0) : null,
        mode === 'percentage' ? (LIMITS.percentage[at] ?? 0) : null,
      ],
    })),
  ]);
  await screen.findByRole('radio', { name: 'Percent' });
  const press = async (to: Mode) => {
    await app.user.click(screen.getByRole('radio', { name: RADIO[to] }));
    await app.settle();
  };
  const stored = async () => {
    const [row] = await app.query<{ limit_mode: Mode }>('SELECT limit_mode FROM budgets');
    const limits = await app.query<{ value: number }>(
      `SELECT COALESCE(limit_amount, limit_share) AS value FROM budget_category_limits
        ORDER BY category_id`,
    );
    return { mode: row?.limit_mode, limits: limits.map(({ value }) => value) };
  };
  const stamps = () =>
    app.query(
      `SELECT updated_at FROM budgets UNION ALL
        SELECT updated_at FROM budget_category_limits`,
    );
  return { ...app, press, stored, stamps };
}

const switched = (from: Mode) => ({ mode: other(from), limits: LIMITS[other(from)] });
const untouched = (from: Mode) => ({ mode: from, limits: LIMITS[from] });

describe.each(['fixed', 'percentage'] as const)('a switch from %s', (from) => {
  it('is sent again after a lost answer and writes nothing more', async () => {
    const app = await openLimits(from);
    app.loseAnswer();
    await app.press(other(from));
    const before = await app.stamps();
    await app.mend();
    expect(await app.stored()).toEqual(switched(from));
    expect(await app.stamps()).toEqual(before);
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(app.unsaved()).toBe(0);
  });

  it('is planned again when a limit changed before it landed', async () => {
    const app = await openLimits(from);
    const column = from === 'fixed' ? 'limit_amount' : 'limit_share';
    const release = app.hold();
    await app.press(other(from));
    await app.meanwhile([
      {
        sql: `UPDATE budget_category_limits SET ${column} = ${column} * 2 WHERE category_id = 'x-a'`,
      },
    ]);
    release();
    await app.settle();
    const [first = 0, ...rest] = LIMITS[other(from)];
    expect(await app.stored()).toEqual({ mode: other(from), limits: [first * 2, ...rest] });
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it('writes nothing when the Budget stands in the new mode already', async () => {
    const app = await openLimits(from);
    await app.meanwhile([
      { sql: 'UPDATE budgets SET limit_mode = ?', params: [other(from)] },
      {
        sql: `UPDATE budget_category_limits SET limit_amount = limit_share * 10, limit_share = NULL
          WHERE limit_share IS NOT NULL AND ? = 'fixed'`,
        params: [other(from)],
      },
      {
        sql: `UPDATE budget_category_limits SET limit_share = limit_amount / 10, limit_amount = NULL
          WHERE limit_amount IS NOT NULL AND ? = 'percentage'`,
        params: [other(from)],
      },
    ]);
    const before = await app.stamps();
    await app.press(other(from));
    expect(await app.stored()).toEqual(switched(from));
    expect(await app.stamps()).toEqual(before);
    expect(screen.queryByText(FAILED)).toBeNull();
  });

  it.each([
    ['on the page', false],
    ['with the page left', true],
  ])('held back every time writes nothing and says so, %s', async (_name, left) => {
    const app = await openLimits(from);
    if (left) app.refuse();
    else app.changeBefore({ sql: 'UPDATE budgets SET amount = amount + 100' });
    await app.press(other(from));
    if (left) {
      await app.go('/accounts');
      app.changeBefore({ sql: 'UPDATE budgets SET amount = amount + 100' });
      await app.retry();
    }
    expect(await screen.findByText(FAILED)).toBeVisible();
    expect(screen.getAllByText(FAILED)).toHaveLength(1);
    expect(await app.stored()).toEqual(untouched(from));
    expect(app.unsaved()).toBe(0);
  });

  it('writes and tells nothing when the Budget is gone', async () => {
    const app = await openLimits(from);
    app.refuse();
    await app.press(other(from));
    await app.meanwhile([{ sql: 'DELETE FROM budgets' }]);
    await app.mend();
    expect(screen.queryByText(FAILED)).toBeNull();
    expect(await app.query('SELECT * FROM budgets')).toEqual([]);
    expect(app.unsaved()).toBe(0);
  });

  it('and back again gives the same limits', async () => {
    const app = await openLimits(from);
    await app.press(other(from));
    await app.press(from);
    expect(await app.stored()).toEqual(untouched(from));
  });

  it('pressed back after a lost answer stays switched back', async () => {
    const app = await openLimits(from);
    app.loseAnswer();
    await app.press(other(from));
    await app.lookAgain();
    await app.press(from);
    await app.mend();
    await app.lookAgain();
    expect(await app.stored()).toEqual(untouched(from));
    expect(app.unsaved()).toBe(0);
  });
});
