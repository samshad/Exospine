import { categorySeed, testCategory } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import {
  type Budget,
  type BudgetId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  currencyInfoFor,
  formatMoneyDisplay,
  type MinorUnits,
} from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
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

const cat = (text: string) => text as CategoryId;
const CATEGORIES = categorySeed([
  testCategory({ id: cat('zf'), name: 'Zed Food', sortOrder: 20 }),
  testCategory({ id: cat('zc'), name: 'Zed Coffee', parentId: cat('zf') }),
  testCategory({ id: cat('zp'), name: 'Zed Pets', sortOrder: 22 }),
  testCategory({ id: cat('zi'), name: 'Zed Pay', kind: 'income', sortOrder: 24 }),
]);
const IN_SCOPE = [cat('zf'), cat('zc'), cat('zp')];

const limit = (categoryId: string, amount: number | null, share: number | null = null) => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('food', ?, ?, ?, 0)`,
  params: [categoryId, amount, share],
});

function setup(overrides: Partial<Budget> = {}, limits: ReturnType<typeof limit>[] = []) {
  const c = controlledStart([
    ...ONBOARDED,
    ...CATEGORIES,
    budgetStatement(
      testBudget({
        id: 'food' as BudgetId,
        name: 'Food',
        amount: 40000 as MinorUnits,
        startDate: '2026-12-01' as CivilDate,
        includedCategoryIds: IN_SCOPE,
        ...overrides,
      }),
    ),
    ...limits,
  ]);
  renderApp({ path: '/plan/budgets/food/limits', start: c.start });
  return Object.assign(userEvent.setup({ advanceTimers: vi.advanceTimersByTime }), {
    stop: c.stop,
    holdWrites: c.holdWrites,
  });
}

describe('Category limits page', () => {
  it('shows the Budget name over the title, a card per Category and No limit', async () => {
    setup();
    expect(await screen.findByRole('heading', { name: 'Category limits' })).toBeVisible();
    expect(screen.getByText('Food')).toBeVisible();
    expect(await screen.findByText('Zed Food')).toBeVisible();
    expect(screen.getByText('Zed Pets')).toBeVisible();
    expect(screen.getAllByText('No limit')).toHaveLength(2);
    expect(screen.queryByText('Zed Pay')).toBeNull();
  });

  it('expands and collapses Subcategories', async () => {
    const user = setup();
    await screen.findByText('Zed Food');
    expect(screen.queryByText('Zed Coffee')).toBeNull();
    await user.click(screen.getByRole('button', { name: 'Expand subcategories' }));
    expect(screen.getByText('Subcategories')).toBeVisible();
    expect(screen.getByText('Zed Coffee')).toBeVisible();
    await user.click(screen.getByRole('button', { name: 'Collapse subcategories' }));
    expect(screen.queryByText('Zed Coffee')).toBeNull();
  });

  it('says so when no Category is in scope', async () => {
    setup({ includedCategoryIds: [cat('zi')] });
    expect(await screen.findByText("No categories in this budget's scope.")).toBeVisible();
  });

  it('shows the Allocated bar, counting the same Side only, red when over the Budget', async () => {
    setup({}, [limit('zf', 30000), limit('zp', 20000), limit('zi', 99900)]);
    const text = await screen.findByText(/^Allocated · /);
    expect(text).toHaveTextContent('$500.00 CAD / $400.00 CAD');
    expect(screen.getByRole('progressbar', { name: 'Allocated category limits' })).toBeVisible();
    expect(screen.getByTestId('meter-badge')).toBeVisible();
    expect(text).toHaveClass('text-destructive');
  });

  it('shows a Percent limit as its share of the base money (owner item 1: "25% of $400.00")', async () => {
    setup({ limitMode: 'percentage' }, [limit('zf', null, 2500)]);
    const base = formatMoneyDisplay(40000, currencyInfoFor('CAD' as CurrencyCode));
    expect(await screen.findByText(`25% of ${base}`)).toBeVisible();
    expect(screen.getByText(/^Allocated · 25% \/ 100%/)).toBeVisible();
  });

  it('colours Subcategory limits red when they pass the parent limit', async () => {
    const user = setup({}, [limit('zf', 1000), limit('zc', 5000)]);
    await screen.findByText('Zed Food');
    await user.click(screen.getByRole('button', { name: 'Expand subcategories' }));
    expect(screen.getByText('Zed Coffee').closest('ul')).toHaveAttribute(
      'data-over-parent',
      'true',
    );
  });

  it('says Subcategory limits are over the parent limit without expanding the card', async () => {
    setup({}, [limit('zf', 1000), limit('zc', 5000)]);
    expect(await screen.findByText('Subcategory limits are over this limit')).toBeVisible();
    expect(screen.queryByText('Zed Coffee')).toBeNull();
  });

  it('shows no over-parent warning when Subcategory limits fit the parent limit', async () => {
    setup({}, [limit('zf', 5000), limit('zc', 1000)]);
    await screen.findByText('Zed Food');
    expect(screen.queryByText('Subcategory limits are over this limit')).toBeNull();
  });

  it('saves a limit from the dialog, with Save disabled on bad text', async () => {
    const user = setup();
    await user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Category limit' });
    expect(within(dialog).getByText('Zed Pets')).toBeVisible();
    expect(within(dialog).queryByRole('button', { name: 'Remove limit' })).toBeNull();
    const field = within(dialog).getByLabelText('Limit (CAD)');
    await user.type(field, 'abc');
    expect(within(dialog).getByText('Enter a valid amount of 0 or more.')).toBeVisible();
    expect(within(dialog).getByRole('button', { name: 'Save' })).toBeDisabled();
    await user.clear(field);
    await user.type(field, '75');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('$75.00 CAD')).toBeVisible();
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('says so when a limit save was not kept (owner item 2)', async () => {
    const user = setup();
    await user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Category limit' });
    await user.type(within(dialog).getByLabelText('Limit (CAD)'), '75');
    user.stop();
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText("Couldn't save Zed Pets. Nothing was changed.")).toBeVisible();
    expect(screen.queryByText('Saved.')).toBeNull();
  });

  it('says the conversion changed nothing when it was not kept (owner item 5)', async () => {
    const user = setup({}, [limit('zf', 10000)]);
    await screen.findByText('$100.00 CAD');
    user.stop();
    await user.click(screen.getByRole('radio', { name: 'Percent' }));
    expect(
      await screen.findByText("Couldn't change the limits. Nothing was changed."),
    ).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Amount' })).toBeChecked();
  });

  it('closes without a write or a toast when a blank limit is saved on a Category with none', async () => {
    const user = setup();
    await user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Category limit' });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(screen.queryByText('Saved.')).toBeNull();
    expect(screen.getAllByText('No limit')).toHaveLength(2);
  });

  it('shows "Converting limits" and locks the switch while the conversion runs', async () => {
    const user = setup({}, [limit('zf', 10000)]);
    await screen.findByText('$100.00 CAD');
    const release = user.holdWrites();
    await user.click(screen.getByRole('radio', { name: 'Percent' }));
    expect(await screen.findByRole('status', { name: 'Converting limits' })).toBeVisible();
    expect(screen.getByRole('radio', { name: 'Amount' })).toBeDisabled();
    release();
    await waitFor(() => {
      expect(screen.queryByRole('status', { name: 'Converting limits' })).toBeNull();
    });
  });

  it('refuses a Percent over 1000%', async () => {
    const user = setup({ limitMode: 'percentage' });
    await user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Category limit' });
    await user.type(within(dialog).getByLabelText('Limit percent'), '1001');
    expect(within(dialog).getByText('Percent cannot exceed 1000%.')).toBeVisible();
  });

  it('removes a limit with Remove limit, and Undo brings it back', async () => {
    const user = setup({}, [limit('zp', 7500)]);
    await user.click(await screen.findByRole('button', { name: /Zed Pets/ }));
    const dialog = await screen.findByRole('dialog', { name: 'Category limit' });
    await user.click(within(dialog).getByRole('button', { name: 'Remove limit' }));
    expect(await screen.findByText('Zed Pets limit removed')).toBeVisible();
    await waitFor(() => {
      expect(screen.getAllByText('No limit')).toHaveLength(2);
    });
    await user.click(screen.getByRole('button', { name: 'Undo' }));
    expect(await screen.findByText('$75.00 CAD')).toBeVisible();
  });

  it('converts to Percent through the switch', async () => {
    const user = setup({}, [limit('zf', 10000)]);
    await screen.findByText('$100.00 CAD');
    await user.click(screen.getByRole('radio', { name: 'Percent' }));
    expect(await screen.findByText('25% of $400.00 CAD')).toBeVisible();
  });

  it('hides an archived Category unless it still has a limit', async () => {
    const c = controlledStart([
      ...ONBOARDED,
      ...categorySeed([
        testCategory({ id: cat('za'), name: 'Zed Old', isArchived: true }),
        testCategory({ id: cat('zk'), name: 'Zed Kept', isArchived: true }),
      ]),
      budgetStatement(
        testBudget({
          id: 'food' as BudgetId,
          name: 'Food',
          amount: 40000 as MinorUnits,
          startDate: '2026-12-01' as CivilDate,
          includedCategoryIds: [cat('za'), cat('zk')],
        }),
      ),
      limit('zk', 5000),
    ]);
    renderApp({ path: '/plan/budgets/food/limits', start: c.start });
    expect(await screen.findByText('Zed Kept')).toBeVisible();
    expect(screen.queryByText('Zed Old')).toBeNull();
  });

  it('says the Budget is gone for an unknown id', async () => {
    renderApp({ path: '/plan/budgets/nope/limits', seed: [...ONBOARDED] });
    expect(await screen.findByRole('link', { name: 'Back to Plan' })).toBeVisible();
  });
});
