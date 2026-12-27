import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { Budget, BudgetId, CategoryId, CivilDate, EntryId, MinorUnits } from '@/domain';
import type * as BudgetsDb from '@/db/budgets';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

const chartRead = vi.hoisted(() => ({ fail: false }));

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
vi.mock('@/db/budgets', async (importOriginal) => {
  const actual = await importOriginal<typeof BudgetsDb>();
  return {
    ...actual,
    useBudgetCategoryTotals: (...args: Parameters<typeof actual.useBudgetCategoryTotals>) => {
      const query = actual.useBudgetCategoryTotals(...args);
      return chartRead.fail
        ? { ...query, isError: true, isSuccess: false, data: undefined }
        : query;
    },
  };
});

beforeEach(() => {
  chartRead.fail = false;
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const date = (text: string) => text as CivilDate;
const FOOD: Partial<Budget> = {
  id: 'food' as BudgetId,
  name: 'Food',
  startDate: date('2026-12-01'),
};
const spent = (id: string, cents: number, categoryId: string, extra = {}) =>
  testEntry({
    id: id as EntryId,
    categoryId: categoryId as CategoryId,
    occurredOn: date('2026-12-05'),
    amount: cents as MinorUnits,
    ...extra,
  });
const GROCERIES_AND_DINING = entrySeed([
  spent('e1', 12000, 'cat-groceries'),
  spent('e2', 4000, 'cat-dining-out'),
]);
const limitOn = (categoryId: string, amount: number) => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('food', ?, ?, NULL, 0)`,
  params: [categoryId, amount],
});

function open(
  entries: ReturnType<typeof entrySeed>,
  extra: ReturnType<typeof budgetStatement>[] = [],
  budget: Partial<Budget> = FOOD,
) {
  return renderApp({
    path: '/plan/budgets/food',
    seed: [...ONBOARDED, budgetStatement(testBudget(budget)), ...entries, ...extra],
  });
}

const cellsOf = (row: HTMLElement | undefined) =>
  [...(row?.children ?? [])].map((cell) => cell.textContent);
const card = () => screen.findByRole('region', { name: 'Category breakdown' });

describe('Category breakdown card (stories 97, 108)', () => {
  it('shows a donut named Category breakdown, Spent over the total, and a row per Category', async () => {
    open(GROCERIES_AND_DINING);
    const region = await card();
    const donut = within(region).getByRole('group', { name: 'Category breakdown' });
    expect(
      within(donut)
        .getAllByRole('button')
        .map((slice) => slice.getAttribute('aria-label')),
    ).toEqual(['Groceries, $120.00 CAD, 75%', 'Dining Out, $40.00 CAD, 25%']);
    // The donut centre and the table's column header.
    expect(within(region).getAllByText('Spent')).toHaveLength(2);
    expect(region).toHaveTextContent('$160.00 CAD');
    const rows = within(region).getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('Groceries');
    expect(rows[0]).toHaveTextContent('1 entry');
    expect(rows[0]).toHaveTextContent('$120.00 CAD');
    expect(rows[0]).toHaveTextContent('75% of spent');
    expect(rows[1]).toHaveTextContent('25% of spent');
  });

  it('reads out the biggest part by default and the hovered part (D3)', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(GROCERIES_AND_DINING);
    const region = await card();
    expect(within(region).getByText('Groceries · Spent $120.00 CAD · Share 75%')).toHaveAttribute(
      'aria-hidden',
      'true',
    );
    const donut = within(region).getByRole('group', { name: 'Category breakdown' });
    const dining = within(donut).getByRole('button', { name: /^Dining Out/ });
    await user.hover(dining);
    expect(
      within(region).getByText('Dining Out · Spent $40.00 CAD · Share 25%'),
    ).toBeInTheDocument();
    await user.unhover(dining);
    expect(
      within(region).getByText('Groceries · Spent $120.00 CAD · Share 75%'),
    ).toBeInTheDocument();
  });

  it('says Earned for an Income Budget', async () => {
    open(entrySeed([spent('in1', 5000, 'cat-salary', { direction: 'inflow' })]), [], {
      ...FOOD,
      side: 'income',
    });
    const region = await card();
    expect(within(region).getAllByText('Earned')).toHaveLength(2);
    expect(within(region).getAllByRole('listitem')[0]).toHaveTextContent('100% of earned');
  });

  it('has a table with Category, Spent, Entries, Share and Limit and one row per row (story 108)', async () => {
    open(GROCERIES_AND_DINING, [limitOn('cat-groceries', 20000)]);
    const table = within(await card()).getByRole('table', { name: 'Category breakdown' });
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((h) => h.textContent),
    ).toEqual(['Category', 'Spent', 'Entries', 'Share', 'Limit']);
    const [, groceries, dining] = within(table).getAllByRole('row');
    expect(cellsOf(groceries)).toEqual(['Groceries', '$120.00 CAD', '1', '75%', '$200.00 CAD']);
    expect(cellsOf(dining)).toEqual(['Dining Out', '$40.00 CAD', '1', '25%', '']);
  });

  it('shows the limit on its row', async () => {
    open(GROCERIES_AND_DINING, [limitOn('cat-groceries', 20000)]);
    expect(within(await card()).getAllByRole('listitem')[0]).toHaveTextContent('Limit $200.00 CAD');
  });

  it('does not take the hero button names, so each hero query matches once (R1)', async () => {
    open(GROCERIES_AND_DINING);
    await card();
    expect(screen.getAllByRole('button', { name: /Remaining/ })).toHaveLength(1);
    expect(screen.queryAllByRole('button', { name: /^Spent/ })).toHaveLength(0);
  });

  it('highlights a row when its slice is focused, and does not filter the list', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(GROCERIES_AND_DINING);
    const region = await card();
    await user.click(within(region).getByRole('button', { name: 'Groceries, $120.00 CAD, 75%' }));
    expect(within(region).getAllByRole('listitem')[0]).toHaveClass('bg-muted');
    expect(within(region).getAllByRole('listitem')).toHaveLength(2);
  });

  it('colours a slice by its Category, else the next preset colour without Red', async () => {
    const tint = {
      sql: "UPDATE categories SET colour = 4279383126 WHERE id = 'cat-groceries'",
      params: [],
    };
    open(
      entrySeed([
        spent('e1', 5000, 'cat-groceries'),
        spent('e2', 4000, 'cat-dining-out'),
        spent('e3', 3000, 'cat-transport'),
        spent('e4', 2000, 'cat-housing'),
        spent('e5', 1000, 'cat-health'),
      ]),
      [tint],
    );
    const fills = within(within(await card()).getByRole('group'))
      .getAllByRole('button')
      .map((slice) => slice.querySelector('path')?.getAttribute('fill'));
    expect(fills).toEqual(['#123456', '#2e7d32', '#1565c0', '#6a1b9a', '#ef6c00']);
  });
});

describe('Breakdown toggles (story 98)', () => {
  const SUB = categorySeed([
    testCategory({
      id: 'cat-produce' as CategoryId,
      name: 'Produce',
      parentId: 'cat-groceries' as CategoryId,
      sortOrder: 20,
    }),
  ]);
  const entries = () =>
    entrySeed([
      spent('e1', 12000, 'cat-groceries', { subcategoryId: 'cat-produce' as CategoryId }),
      spent('e2', 4000, 'cat-dining-out'),
    ]);

  it('leaves the empty toggle out when no empty Category has a limit', async () => {
    open(entries(), SUB);
    const region = await card();
    expect(within(region).getByRole('button', { name: 'Show subcategories' })).toBeVisible();
    expect(within(region).queryByRole('button', { name: /empty categor/ })).not.toBeInTheDocument();
  });

  it('shows Subcategories and empty Categories with limits, and keeps both after a remount', async () => {
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    const view = open(entries(), [...SUB, limitOn('cat-health', 5000)]);
    const region = await card();
    expect(within(region).getAllByRole('listitem')).toHaveLength(2);
    await user.click(within(region).getByRole('button', { name: 'Show subcategories' }));
    expect(await within(region).findByRole('button', { name: 'Group by category' })).toBeVisible();
    expect(within(region).getAllByRole('listitem')).toHaveLength(3);
    await user.click(
      within(region).getByRole('button', { name: 'Show 1 empty category with limits' }),
    );
    const health = (await within(region).findAllByRole('listitem')).at(-1);
    expect(health).toHaveTextContent('Health');
    expect(health).toHaveTextContent('No entries');
    expect(health).toHaveTextContent('Limit $50.00 CAD');
    expect(within(region).getByRole('button', { name: 'Hide empty categories' })).toBeVisible();

    await act(async () => {
      await view.router.navigate('/plan/budgets');
    });
    await act(async () => {
      await view.router.navigate('/plan/budgets/food');
    });
    const again = await card();
    expect(await within(again).findByRole('button', { name: 'Group by category' })).toBeVisible();
    expect(within(again).getByRole('button', { name: 'Hide empty categories' })).toBeVisible();
    expect(within(again).getAllByRole('listitem')).toHaveLength(4);
  });
});

describe('Breakdown card states (stories 97, 108; plan §3)', () => {
  it('shows LoadError inside the card when the read fails, and Retry loads it', async () => {
    chartRead.fail = true;
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    open(GROCERIES_AND_DINING);
    const region = await card();
    expect(within(region).getByRole('alert')).toHaveTextContent('Could not load the budget.');
    chartRead.fail = false;
    await user.click(within(region).getByRole('button', { name: 'Retry' }));
    expect(await within(region).findByRole('group', { name: 'Category breakdown' })).toBeVisible();
  });

  it('shows the too-large notice instead of a chart', async () => {
    open(
      entrySeed([
        spent('big1', Number.MAX_SAFE_INTEGER, 'cat-groceries'),
        spent('big2', Number.MAX_SAFE_INTEGER, 'cat-dining-out'),
      ]),
    );
    const region = await card();
    expect(within(region).getByRole('status')).toBeVisible();
    expect(within(region).queryByRole('group')).not.toBeInTheDocument();
  });

  it('shows no sentence of its own when nothing is counted (the Entries list says it)', async () => {
    open([]);
    const region = await card();
    expect(region).not.toHaveTextContent('No entries count in this budget yet.');
    expect(within(region).getByRole('button', { name: 'Show subcategories' })).toBeVisible();
  });

  it('shows the new period after midnight (story 59)', async () => {
    vi.setSystemTime(new Date('2026-12-01T03:58:00Z')); // Nov 30, 23:58 in Halifax
    open(
      entrySeed([
        spent('nov', 7000, 'cat-groceries', { occurredOn: date('2026-11-20') }),
        spent('dec', 3000, 'cat-dining-out', { occurredOn: date('2026-12-02') }),
      ]),
      [],
      { ...FOOD, startDate: date('2026-11-01') },
    );
    expect(within(await card()).getAllByRole('listitem')).toHaveLength(1);
    expect(await card()).toHaveTextContent('Groceries');
    act(() => {
      vi.advanceTimersByTime(2 * 60 * 1000);
    });
    await waitFor(async () => {
      const [row] = within(await card()).getAllByRole('listitem');
      expect(row).toHaveTextContent('Dining Out');
    });
    expect(within(await card()).getAllByRole('listitem')).toHaveLength(1);
  });
});
