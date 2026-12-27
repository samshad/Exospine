import { bookSeed, entrySeed, testBook, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type {
  BookId,
  Budget,
  BudgetId,
  CategoryId,
  CivilDate,
  EntryId,
  MinorUnits,
} from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { ONBOARDED, renderApp } from './helpers/render-app';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: true });
  vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
});
afterEach(() => {
  vi.useRealTimers();
});

const date = (text: string) => text as CivilDate;
const bid = (text: string) => text as BudgetId;
const SHOP = testBook({ id: 'b-shop' as BookId, name: 'Beta Shop', sortOrder: 1 });
const SPENT = (id: string, cents: number, on = '2026-12-05') =>
  testEntry({ id: id as EntryId, occurredOn: date(on), amount: cents as MinorUnits });
const SPENT_PREF = {
  sql: "INSERT INTO device_preferences (key, value) VALUES ('budgetTotalDisplay', 'spent')",
  params: [],
};

const budgetSeed = (list: Partial<Budget>[]) => list.map((o) => budgetStatement(testBudget(o)));

function open(seed: ReturnType<typeof budgetSeed>, extra: ReturnType<typeof entrySeed> = []) {
  return renderApp({ path: '/plan', seed: [...ONBOARDED, ...seed, ...extra] });
}

const FOOD = { id: bid('food'), name: 'Food', startDate: date('2026-12-01') };

/** The block a heading starts. */
function groupOf(heading: HTMLElement): HTMLElement {
  const block = heading.closest('div');
  if (block === null) throw new Error('heading has no block');
  return block;
}

describe('Plan Budgets section (stories 2 to 7)', () => {
  it('lists each Budget with name, status, meter and the Remaining amount line (story 2)', async () => {
    open(budgetSeed([FOOD]), entrySeed([SPENT('e1', 12000)]));
    const row = await screen.findByRole('link', { name: /Food/ });
    expect(within(row).getByText('On track')).toBeVisible();
    expect(within(row).getByRole('progressbar', { name: 'Food' })).toBeVisible();
    expect(row).toHaveTextContent('$480.00 CAD left of $600.00 CAD');
  });

  it('shows an Expense Budget over its limit as a red positive "over" amount (F-01 fix)', async () => {
    open(budgetSeed([FOOD]), entrySeed([SPENT('e1', 45000), SPENT('e2', 20000, '2026-12-06')]));
    const row = await screen.findByRole('link', { name: /Food/ });
    expect(row).toHaveTextContent('$50.00 CAD over $600.00 CAD');
    expect(within(row).getByText('$50.00 CAD')).toHaveClass('text-destructive');
  });

  it('shows an Income Budget above its target as a positive "above" amount in the normal colour (P3)', async () => {
    open(
      budgetSeed([
        { ...FOOD, id: bid('pay'), name: 'Pay', side: 'income', amount: 1000 as MinorUnits },
      ]),
      entrySeed([
        testEntry({
          id: 'in1' as EntryId,
          categoryId: 'cat-salary' as CategoryId,
          direction: 'inflow',
          occurredOn: date('2026-12-02'),
          amount: 1500 as MinorUnits,
        }),
      ]),
    );
    const row = await screen.findByRole('link', { name: /Pay/ });
    expect(row).toHaveTextContent('$5.00 CAD above $10.00 CAD');
    expect(within(row).getByText('$5.00 CAD')).not.toHaveClass('text-destructive');
  });

  it('shows the Spent amount line when the shared preference says so (story 2)', async () => {
    renderApp({
      path: '/plan',
      seed: [...ONBOARDED, ...budgetSeed([FOOD]), ...entrySeed([SPENT('e1', 12000)]), SPENT_PREF],
    });
    expect(await screen.findByRole('link', { name: /spent of/ })).toHaveTextContent(
      '$120.00 CAD spent of $600.00 CAD',
    );
  });

  it('draws Over from 100% with its badge (story 3)', async () => {
    open(budgetSeed([FOOD]), entrySeed([SPENT('e1', 45000), SPENT('e2', 20000, '2026-12-06')]));
    const food = await screen.findByRole('link', { name: /Food/ });
    expect(await within(food).findByText('Over')).toBeVisible();
    expect(within(food).getByTestId('meter-badge')).toHaveTextContent('108%');
  });

  it('shows a warning meter with its icon and badge at 75% (story 3)', async () => {
    open(budgetSeed([FOOD]), entrySeed([SPENT('e1', 45000)]));
    const row = await screen.findByRole('link', { name: /Food/ });
    expect(await within(row).findByTestId('meter-warning-icon')).toBeVisible();
    expect(within(row).getByTestId('meter-badge')).toHaveTextContent('75%');
    expect(within(row).getByText('On track')).toBeVisible();
  });

  it('shows Reached for an Income Budget at 100% (story 3)', async () => {
    open(
      budgetSeed([
        { ...FOOD, id: bid('pay'), name: 'Pay', side: 'income', amount: 1000 as MinorUnits },
      ]),
      entrySeed([
        testEntry({
          id: 'in1' as EntryId,
          categoryId: 'cat-salary' as CategoryId,
          direction: 'inflow',
          occurredOn: date('2026-12-02'),
          amount: 1000 as MinorUnits,
        }),
      ]),
    );
    expect(await screen.findByText('Reached')).toBeVisible();
  });

  it('lists a Budget that is not shown on Overview (story 2, owner decision 13)', async () => {
    open(budgetSeed([{ ...FOOD, isPinned: false }]));
    expect(await screen.findByRole('link', { name: /Food/ })).toBeVisible();
  });

  it('groups Budgets by Book once a business Book is active (story 2)', async () => {
    open([
      ...bookSeed([SHOP]),
      ...budgetSeed([FOOD, { ...FOOD, id: bid('van'), name: 'Van', bookId: SHOP.id }]),
    ]);
    await screen.findByRole('link', { name: /Food/ });
    const headings = screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
    expect(headings).toEqual(['Home', 'Beta Shop']);
    const shop = groupOf(screen.getByRole('heading', { name: 'Beta Shop' }));
    expect(within(shop).getByRole('link', { name: /Van/ })).toBeVisible();
  });

  it('draws no Book headings with only the Home Book (story 5)', async () => {
    open(budgetSeed([FOOD]));
    await screen.findByRole('link', { name: /Food/ });
    expect(screen.queryAllByRole('heading', { level: 3 })).toEqual([]);
  });

  it('puts an ended Budget under Past budgets and an archived one under Archived budgets (story 4)', async () => {
    open(
      budgetSeed([
        FOOD,
        {
          ...FOOD,
          id: bid('trip'),
          name: 'Trip',
          periodUnit: 'custom',
          endDate: date('2026-11-30'),
          startDate: date('2026-11-01'),
          sortOrder: 1,
        },
        { ...FOOD, id: bid('old'), name: 'Old plan', isArchived: true, sortOrder: 2 },
      ]),
    );
    await screen.findByRole('link', { name: /Food/ });
    const past = groupOf(screen.getByRole('heading', { name: 'Past budgets' }));
    expect(within(past).getByRole('link', { name: /Trip/ })).toBeVisible();
    const toggle = screen.getByRole('button', { name: 'Archived budgets' });
    expect(screen.queryByText('Old plan')).not.toBeInTheDocument();
    await userEvent.setup({ advanceTimers: vi.advanceTimersByTime }).click(toggle);
    expect(await screen.findByRole('link', { name: 'Old plan' })).toBeVisible();
  });

  it('opens Manage from "Edit budgets" and the detail from a row (story 6)', async () => {
    open(budgetSeed([FOOD]));
    const row = await screen.findByRole('link', { name: /Food/ });
    expect(row).toHaveAttribute('href', '/plan/budgets/food');
    expect(screen.getByRole('link', { name: 'Edit budgets' })).toHaveAttribute(
      'href',
      '/plan/budgets',
    );
  });

  it('shows the empty state with "New budget" when there are no Budgets (story 7)', async () => {
    open([]);
    expect(await screen.findByText('No budgets yet')).toBeVisible();
    expect(
      screen.getByText('Create a budget to track spending or income over time.'),
    ).toBeVisible();
    expect(screen.getByRole('link', { name: 'New budget' })).toHaveAttribute(
      'href',
      '/plan/budgets/new',
    );
    expect(screen.queryByRole('link', { name: 'Edit budgets' })).not.toBeInTheDocument();
  });

  it('shows "Could not load your budgets." when the read fails', async () => {
    open([{ sql: 'DROP TABLE budgets', params: [] }]);
    expect(await screen.findByText('Could not load your budgets.')).toBeVisible();
    expect(screen.getByRole('button', { name: 'Retry' })).toBeVisible();
  });
});
