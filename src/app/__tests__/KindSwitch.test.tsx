import { type StartupResult } from '@/db';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { BudgetId, CategoryId, EntryId, MinorUnits } from '@/domain';
import { moneyText } from '@/test/money-text';
import { act, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { controlledStart, type StartControl } from './helpers/controlled-start';
import { ONBOARDED, renderApp } from './helpers/render-app';
import { startClock } from './helpers/schedule-app';
import { row } from './helpers/summary-screen';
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
  testCategory({ id: cat('x-none'), name: 'Zed None', sortOrder: 23 }),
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

const setupUser = () => userEvent.setup({ advanceTimers: vi.advanceTimersByTime });

beforeEach(() => {
  startClock();
});
afterEach(() => {
  vi.useRealTimers();
});

async function openEditor(categoryId: string, seed = SEED) {
  const rendered = renderApp({ path: `/settings/categories/${categoryId}`, seed });
  const user = setupUser();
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

  it('moves the Income and Expense totals and leaves the Account Balance', async () => {
    const { router } = renderApp({ path: '/reports/summary', seed: SEED });
    const user = setupUser();
    const cashCard = async () => {
      const card = (await screen.findByRole('heading', { name: 'Cash' })).closest('li');
      if (card === null) throw new Error('card not found');
      return card;
    };
    expect(await row('CAD', 'Expense')).toBe('Expense$17.00 CAD');
    expect(await row('CAD', 'Income')).toBe('Income$0.00 CAD');
    await act(() => router.navigate('/accounts'));
    expect(within(await cashCard()).getByText(moneyText('−$17.00 CAD'))).toBeInTheDocument();

    await act(() => router.navigate('/settings/categories/x-food'));
    const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
    await user.click(await within(dialog).findByRole('radio', { name: 'Income' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Food" to Income?' });
    await user.click(within(warning).getByRole('button', { name: 'Switch to Income' }));
    expect(await screen.findByText('Saved.')).toBeVisible();

    await act(() => router.navigate('/reports/summary'));
    expect(await row('CAD', 'Expense')).toBe('Expense$12.00 CAD');
    expect(await row('CAD', 'Income')).toBe(moneyText('Income−$5.00 CAD'));
    await act(() => router.navigate('/accounts'));
    expect(within(await cashCard()).getByText(moneyText('−$17.00 CAD'))).toBeInTheDocument();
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
    const { user, dialog } = await openEditor('x-none');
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
    const user = setupUser();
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

describe('Kind switch and the Entry counts read', () => {
  const COUNTS_READ = /FROM entries WHERE category_id = \? OR subcategory_id = \?/;

  // All timers are fake here, not only the date, so the waits below take their full time.
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    vi.setSystemTime(new Date('2026-12-12T15:00:00Z'));
  });

  /** "Zed Food" opened while the counts read is held or failed, as `arrange` sets it. */
  async function openFood(arrange: (control: StartControl, match: RegExp) => void) {
    const match = new RegExp(COUNTS_READ);
    const tested = vi.spyOn(match, 'test');
    const controlled = controlledStart(SEED);
    arrange(controlled.control, match);
    let started: Promise<StartupResult> | undefined;
    // One start for the app and the reads, so "unchanged" looks at the app's own database.
    const start = () => (started ??= controlled.start());
    renderApp({ path: '/settings/categories/x-food', start });
    const user = setupUser();
    const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
    await within(dialog).findByLabelText('Category name');
    const categoryRows = async () => {
      const result = await start();
      if (result.kind !== 'ready') throw new Error('database not ready');
      return result.database.client.query(
        "SELECT * FROM categories WHERE id = 'x-food' OR parent_id = 'x-food' ORDER BY id",
      );
    };
    /** How many reads the held or failed pattern has caught. */
    const hits = () => tested.mock.results.filter((result) => result.value === true).length;
    const saveAsIncome = async () => {
      await user.click(within(dialog).getByRole('radio', { name: 'Income' }));
      await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    };
    return { control: controlled.control, match, dialog, categoryRows, hits, saveAsIncome };
  }

  async function expectSwitchCounts() {
    const warning = await screen.findByRole('dialog', { name: 'Switch "Zed Food" to Income?' });
    expect(within(warning).getByText('2 entries will become Refunds')).toBeVisible();
    expect(within(warning).getByText('1 Refund will count as Income')).toBeVisible();
    expect(within(warning).getByText('2 subcategories will also switch to Income')).toBeVisible();
    expect(within(warning).getByText('2 budgets reference this category')).toBeVisible();
  }

  it('saves nothing while the read is held, and then asks with the right counts', async () => {
    let release = (): void => undefined;
    const until = new Promise<void>((resolve) => {
      release = () => {
        resolve();
      };
    });
    const app = await openFood((control, match) => {
      control.holdReads = { match, until };
    });
    const before = await app.categoryRows();
    expect(before).toHaveLength(3);
    // The read is waiting before Save is pressed, so Save has no counts yet.
    await waitFor(() => {
      expect(app.hits()).toBeGreaterThan(0);
    });
    await app.saveAsIncome();
    // Time for a Save that did not wait for the counts to land. That this one waited shows
    // below: the dialog opens after the release with no second press.
    await act(() => vi.advanceTimersByTimeAsync(2000));
    expect(screen.queryByRole('dialog', { name: /^Switch/ })).not.toBeInTheDocument();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
    expect(await app.categoryRows()).toEqual(before);
    release();
    await expectSwitchCounts();
    expect(await app.categoryRows()).toEqual(before);
  });

  it('saves nothing when the read fails again at Save', async () => {
    const app = await openFood((control, match) => {
      control.failReads = match;
    });
    await waitFor(() => {
      expect(app.hits()).toBeGreaterThan(0);
    });
    // Let any retry of the first read finish, so the next read is the one Save asks for.
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    const before = await app.categoryRows();
    expect(before).toHaveLength(3);
    const failedOnOpen = app.hits();
    await app.saveAsIncome();
    expect(await screen.findByText("Couldn't save Zed Food. Nothing was changed.")).toBeVisible();
    expect(app.hits()).toBeGreaterThan(failedOnOpen);
    expect(screen.queryByRole('dialog', { name: /^Switch/ })).not.toBeInTheDocument();
    expect(app.dialog).toBeVisible();
    expect(screen.queryByText('Saved.')).not.toBeInTheDocument();
    expect(await app.categoryRows()).toEqual(before);
  });

  it('reads the counts again at Save after that read failed, and asks with them', async () => {
    const app = await openFood((control, match) => {
      control.failReads = match;
    });
    await waitFor(() => {
      expect(app.hits()).toBeGreaterThan(0);
    });
    // Let any retry of the first read finish, so the next read is the one Save asks for.
    await act(() => vi.advanceTimersByTimeAsync(10_000));
    const failedOnOpen = app.hits();
    app.control.failReads = null;
    // The same pattern, now let through at once, so the read that works is counted too.
    app.control.holdReads = { match: app.match, until: Promise.resolve() };
    await app.saveAsIncome();
    await expectSwitchCounts();
    expect(app.hits()).toBeGreaterThan(failedOnOpen);
  });
});
