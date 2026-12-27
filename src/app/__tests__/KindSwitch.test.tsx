import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { BudgetId, CategoryId, EntryId, MinorUnits } from '@/domain';
import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { controlledStart } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { TAX_ON } from './helpers/tax-entry-seed';

const cat = (text: string) => text as CategoryId;
const entry = (text: string) => text as EntryId;

const CATEGORIES = categorySeed([
  testCategory({ id: cat('x-food'), name: 'Zed Food', sortOrder: 20 }),
  testCategory({ id: cat('x-coffee'), name: 'Zed Coffee', parentId: cat('x-food') }),
  testCategory({ id: cat('x-tea'), name: 'Zed Tea', parentId: cat('x-food'), sortOrder: 1 }),
  testCategory({ id: cat('x-solo'), name: 'Zed Solo', sortOrder: 21 }),
  testCategory({ id: cat('x-one'), name: 'Zed One', sortOrder: 22 }),
  testCategory({ id: cat('x-one-sub'), name: 'Zed One Sub', parentId: cat('x-one') }),
]);

const ENTRIES = entrySeed([
  testEntry({ id: entry('e1'), categoryId: cat('x-food'), amount: 500 as MinorUnits }),
  testEntry({ id: entry('e2'), categoryId: cat('x-food'), subcategoryId: cat('x-coffee') }),
  testEntry({ id: entry('e3'), categoryId: cat('x-food'), direction: 'inflow' }),
  testEntry({ id: entry('e4'), categoryId: cat('x-one'), subcategoryId: cat('x-one-sub') }),
]);

const BUDGETS = [
  budgetStatement(testBudget({ id: 'b1' as BudgetId, includedCategoryIds: [cat('x-food')] })),
  budgetStatement(
    testBudget({ id: 'b2' as BudgetId, name: 'Other', excludedCategoryIds: [cat('x-coffee')] }),
  ),
  budgetStatement(
    testBudget({ id: 'b3' as BudgetId, name: 'Solo', includedCategoryIds: [cat('x-one')] }),
  ),
  budgetStatement(
    testBudget({ id: 'b4' as BudgetId, name: 'Alone', includedCategoryIds: [cat('x-solo')] }),
  ),
];

const SEED = [...ONBOARDED, ...CATEGORIES, ...ENTRIES, ...BUDGETS];

async function openEditor(categoryId: string, seed = SEED) {
  const rendered = renderApp({ path: `/settings/categories/${categoryId}`, seed });
  const user = userEvent.setup();
  const dialog = await screen.findByRole('dialog', { name: /^Edit (sub)?category$/ });
  await within(dialog).findByLabelText('Category name');
  return { ...rendered, user, dialog };
}

describe('Kind switch dialog', () => {
  it('lists what changes, and Cancel keeps the editor open and changes nothing', async () => {
    const { user, dialog } = await openEditor('x-food');
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Food" to Income?' });
    expect(within(warning).getByText('2 entries will become Refunds')).toBeVisible();
    expect(within(warning).getByText('1 Refund will count as Income')).toBeVisible();
    expect(within(warning).getByText('2 subcategories will also switch to Income')).toBeVisible();
    expect(within(warning).getByText('2 budgets reference this category')).toBeVisible();
    expect(
      within(warning).getByText(
        "Past Income and Expense totals will update. Account balances won't change.",
      ),
    ).toBeVisible();
    expect(within(warning).getByRole('button', { name: 'Cancel' })).toHaveFocus();
    await user.click(within(warning).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog', { name: /^Switch/ })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it('switches the Category and its Subcategories when confirmed', async () => {
    const { user, dialog, router } = await openEditor('x-food');
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Food" to Income?' });
    await user.click(within(warning).getByRole('button', { name: 'Switch to Income' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(router.state.location.pathname).toBe('/settings/categories');
    await user.click(await screen.findByRole('link', { name: 'Zed Tea' }));
    const sub = await screen.findByRole('dialog', { name: 'Edit subcategory' });
    expect(await within(sub).findByRole('radio', { name: 'Income' })).toBeChecked();
  });

  it('adds the tax totals to the last line with Tax on', async () => {
    const { user, dialog } = await openEditor('x-food', [...SEED, TAX_ON]);
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Food" to Income?' });
    expect(
      within(warning).getByText(
        "Past Income, Expense and tax totals will update. Account balances won't change.",
      ),
    ).toBeVisible();
  });

  it('uses the singular forms', async () => {
    const { user, dialog } = await openEditor('x-one');
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed One" to Income?' });
    expect(within(warning).getByText('1 entry will become a Refund')).toBeVisible();
    expect(within(warning).getByText('1 subcategory will also switch to Income')).toBeVisible();
    expect(within(warning).getByText('1 budget references this category')).toBeVisible();
    expect(within(warning).queryByText(/Refund will count/)).not.toBeInTheDocument();
  });

  it('saves straight away when nothing is affected', async () => {
    const { user, dialog } = await openEditor('x-solo');
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: /^Switch/ })).not.toBeInTheDocument();
  });

  const BUDGET_READS = [
    ['Budgets', /FROM budgets ORDER BY/],
    ['limits', /FROM budget_category_limits/],
  ] as const;

  /** "Zed One" opened while `read` fails, with a second Budget that only limits it. */
  async function openWithFailedRead(read: RegExp) {
    const capped = [
      budgetStatement(testBudget({ id: 'b5' as BudgetId, name: 'Capped' })),
      {
        sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
          VALUES ('b5', 'x-one', 100, NULL, 0)`,
        params: [],
      },
    ];
    const controlled = controlledStart([...SEED, ...capped]);
    controlled.control.failReads = read;
    renderApp({ path: '/settings/categories/x-one', start: controlled.start });
    const user = userEvent.setup();
    const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
    await within(dialog).findByLabelText('Category name');
    return { control: controlled.control, user, dialog };
  }

  it.each(BUDGET_READS)('reads the %s again at Save after that read failed', async (_, read) => {
    const { control, user, dialog } = await openWithFailedRead(read);
    control.failReads = null;
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed One" to Income?' });
    expect(within(warning).getByText('2 budgets reference this category')).toBeVisible();
  });

  it.each(BUDGET_READS)('saves nothing when the %s cannot be read again', async (_, read) => {
    const { user, dialog } = await openWithFailedRead(read);
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText("Couldn't save Zed One. Nothing was changed.")).toBeVisible();
    expect(screen.queryByRole('dialog', { name: /^Switch/ })).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'Edit category' })).toBeVisible();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
  });

  it('does not open the dialog for a Budget alone', async () => {
    const { user, dialog } = await openEditor('x-solo');
    expect(dialog).toBeVisible();
    await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await screen.findByText('Saved.')).toBeVisible();
    expect(screen.queryByRole('dialog', { name: /^Switch/ })).not.toBeInTheDocument();
  });
});
