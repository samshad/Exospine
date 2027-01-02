/**
 * Forgive and the recurring contribution do not wait for the count of how often each Category was
 * used (R13, R14, #987). Today is 2 January 2027.
 */
import type { Statement } from '@/db';
import {
  categorySeed,
  entrySeed,
  loanRow,
  loanStatement,
  testCategory,
  testEntry,
  testLoan,
} from '@/db/testing';
import { goalStatement, testGoal } from '@/db/testing/goal-fixture';
import type { CategoryId, CivilDate, EntryId, GoalId, LoanId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { choice, FULL_PERSON, onToday, used } from './helpers/category-picker';
import { openCounting } from './helpers/held-count';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

type App = ReturnType<typeof openCounting>;

const LOAN = 'l1' as LoanId;

const usedIncome = (category: string, times: number): Statement[] =>
  entrySeed(
    Array.from({ length: times }, (_, i) =>
      testEntry({
        id: `${category}-${String(i)}` as EntryId,
        title: `Used ${category} ${String(i)}`,
        categoryId: category as CategoryId,
        direction: 'inflow',
        occurredOn: '2026-12-01' as CivilDate,
      }),
    ),
  );

/** Two Income Categories of the person's own, after the 8 ready-made ones. */
const OWN_INCOME = categorySeed([
  testCategory({ id: 'cat-side' as CategoryId, name: 'Side jobs', kind: 'income' }),
  testCategory({ id: 'cat-tips' as CategoryId, name: 'Tips', kind: 'income' }),
]);

interface Form {
  form: string;
  path: string;
  seed: readonly Statement[];
  /** Opens the dialog, runs `before`, then switches to the mode that shows the Category. */
  open: (app: App, before: () => Promise<void>) => Promise<HTMLElement>;
  inListOrder: readonly string[];
  mostUsed: readonly string[];
  /** A chip of the list order that nobody used. */
  pick: string;
  /** The Category ids of the rows that saving stores. */
  rows: string;
  stored: readonly string[];
  /** After a Reload: the saved Entry itself shows what was picked. */
  expectShown: (app: App) => Promise<void>;
  save: (app: App, form: HTMLElement) => Promise<void>;
}

const FORMS: readonly Form[] = [
  {
    form: 'Forgive with "Count as expense"',
    path: `/plan/loans/${LOAN}`,
    seed: [
      ...FULL_PERSON,
      loanStatement(testLoan({ id: LOAN, name: 'Loan to Sam', direction: 'lent' })),
      ...entrySeed([loanRow('p1', LOAN, 'loan-principal', 100000)]),
      ...used('cat-travel', 5),
      ...used('cat-pets', 4),
      ...used('cat-insurance', 3),
    ],
    open: async (app, before) => {
      await app.user.click(await screen.findByRole('button', { name: 'Forgive remaining' }));
      const form = await screen.findByRole('dialog', { name: 'Forgive remaining' });
      await before();
      await app.user.click(within(form).getByRole('radio', { name: 'Count as expense' }));
      return form;
    },
    inListOrder: [
      'Groceries',
      'Dining Out',
      'Bills and Utilities',
      'Housing',
      'Health',
      'Car',
      'Shopping',
      'Other Expense',
    ],
    mostUsed: [
      'Groceries',
      'Dining Out',
      'Bills and Utilities',
      'Housing',
      'Health',
      'Travel',
      'Pets',
      'Insurance',
    ],
    pick: 'Other Expense',
    rows: `SELECT category_id FROM entries WHERE id != 'p1' AND title NOT LIKE 'Used %'`,
    stored: ['cat-other-expense'],
    expectShown: async (app) => {
      app.reload('/entries');
      const tick = await screen.findByRole('checkbox', { name: 'Select Forgiven: Loan to Sam' });
      expect(tick.parentElement).toHaveTextContent('No account · Other Expense');
    },
    save: async (app, form) => {
      await app.user.click(within(form).getByRole('button', { name: 'Forgive remaining' }));
    },
  },
  {
    form: 'a recurring contribution in Income mode',
    path: '/plan/goals/g1',
    seed: [
      ...FULL_PERSON,
      ...OWN_INCOME,
      goalStatement(testGoal({ id: 'g1' as GoalId, name: 'Trip' })),
      ...usedIncome('cat-tips', 5),
      ...usedIncome('cat-side', 4),
    ],
    open: async (app, before) => {
      await app.user.click(await screen.findByRole('button', { name: 'Recurring contribution' }));
      const form = await screen.findByRole('dialog', { name: 'Recurring contribution' });
      await before();
      await app.user.click(within(form).getByRole('radio', { name: 'Income' }));
      return form;
    },
    inListOrder: [
      'Salary',
      'Pension and Retirement',
      'Government Benefits',
      'Business Income',
      'Savings and Investments',
      'Rental Income',
      'Family and Gifts',
      'Other Income',
    ],
    mostUsed: [
      'Salary',
      'Pension and Retirement',
      'Government Benefits',
      'Business Income',
      'Savings and Investments',
      'Rental Income',
      'Side jobs',
      'Tips',
    ],
    pick: 'Other Income',
    rows: `SELECT category_id FROM entries WHERE goal_id = 'g1'`,
    // The first one, due today, and the next occurrence.
    stored: ['cat-other-income', 'cat-other-income'],
    expectShown: async (app) => {
      const [waiting] = await app.query(
        "SELECT id FROM entries WHERE goal_id = 'g1' AND status = 'scheduled'",
      );
      app.reload(`/entries/${String(waiting?.id)}`);
      const edit = await screen.findByRole('dialog', { name: 'Edit entry' });
      await within(edit).findByRole('searchbox', { name: 'Search categories' });
      expect(choice(edit).chosen()).toEqual(['Other Income']);
    },
    save: async (app, form) => {
      await app.user.type(within(form).getByLabelText('Amount per contribution'), '50');
      await app.user.click(within(form).getByRole('button', { name: 'Save' }));
    },
  },
];

/** The Category choice is opened while the count is held, or only once it has answered. */
async function openForm(row: Form, { answeredFirst = false } = {}) {
  const app = openCounting(row.path, row.seed);
  const form = await row.open(app, async () => {
    await waitFor(() => {
      expect(app.waiting()).toBeGreaterThan(0);
    });
    if (answeredFirst) await app.answer();
  });
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  return { app, form, category: choice(form) };
}

describe.each(FORMS)('$form', (row) => {
  it('gives the most used Categories once the count has answered (R13)', async () => {
    const { category } = await openForm(row, { answeredFirst: true });

    expect(category.shown()).toEqual(row.mostUsed);
  });

  it('keeps an open choice in the order of the list when the count answers (R14)', async () => {
    const { app, category } = await openForm(row);
    expect(category.shown()).toEqual(row.inListOrder);

    await app.answer();

    expect(category.shown()).toEqual(row.inListOrder);
  });

  it('stores what was picked before the count answered, and shows it after a Reload (R13, R14)', async () => {
    const { app, form, category } = await openForm(row);
    await app.user.click(category.button(row.pick));

    await app.answer();

    expect(category.shown()).toEqual(row.inListOrder);
    expect(category.chosen()).toEqual([row.pick]);
    await row.save(app, form);
    await waitFor(async () => {
      expect((await app.query(row.rows)).map((entry) => entry.category_id)).toEqual(row.stored);
    });

    await row.expectShown(app);
  });
});
