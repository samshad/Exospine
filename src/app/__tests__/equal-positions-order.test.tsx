/**
 * A9 (#696, P5): two Categories, and two Books, with one stored position read in id order on every
 * screen. The id order (aa, zz) differs from the row order (zz first) and the name order (Alpha first).
 */
import type { Statement } from '@/db';
import { bookSeed, categorySeed, entrySeed, testBook, testCategory, testEntry } from '@/db/testing';
import { budgetStatement, testBudget } from '@/db/testing/budget-fixture';
import type { BookId, BudgetId, CategoryId, CivilDate } from '@/domain';
import { cleanup, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';

import { keptStart } from './helpers/kept-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

const category = (id: string, name: string, overrides = {}) =>
  testCategory({ id: id as CategoryId, name, sortOrder: 20, ...overrides });
const book = (id: string, name: string) => testBook({ id: id as BookId, name, sortOrder: 5 });
const limitOn = (categoryId: string): Statement => ({
  sql: `INSERT INTO budget_category_limits (budget_id, category_id, limit_amount, limit_share, updated_at)
    VALUES ('food', ?, 5000, NULL, 0)`,
  params: [categoryId],
});

const SEED: Statement[] = [
  ...ONBOARDED,
  ...categorySeed([
    category('x-zz', 'Alpha Pets'),
    category('x-aa', 'Zulu Pets'),
    category('in-zz', 'Alpha Bonus', { kind: 'income' }),
    category('in-aa', 'Zulu Bonus', { kind: 'income' }),
  ]),
  ...bookSeed([book('bk-zz', 'Alpha Books'), book('bk-aa', 'Zulu Books')]),
  // The create statement appends each new Category, so the shared position is written after it.
  {
    sql: "UPDATE categories SET sort_order = 20 WHERE id LIKE 'x-%' OR id LIKE 'in-%'",
    params: [],
  },
  budgetStatement(
    testBudget({
      id: 'food' as BudgetId,
      name: 'Food',
      startDate: '2026-12-01' as CivilDate,
      includedCategoryIds: ['x-zz' as CategoryId, 'x-aa' as CategoryId],
    }),
  ),
  ...entrySeed([testEntry({ title: 'Lunch' })]),
];

const SUB_LIMIT_SEED: Statement[] = [
  ...SEED,
  ...categorySeed([
    category('sub-zz', 'Alpha Treats', { parentId: 'x-aa' as CategoryId }),
    category('sub-aa', 'Zulu Treats', { parentId: 'x-aa' as CategoryId }),
  ]),
  { sql: "UPDATE categories SET sort_order = 20 WHERE id LIKE 'sub-%'", params: [] },
  limitOn('sub-zz'),
  limitOn('sub-aa'),
];

const CATEGORIES = ['Zulu Pets', 'Alpha Pets'];
const SUMMARY_CATEGORIES = ['Zulu Pets', 'Alpha Pets', 'Zulu Bonus', 'Alpha Bonus'];
const SUBS = ['Zulu Treats', 'Alpha Treats'];
const BOOKS = ['Zulu Books', 'Alpha Books'];

type User = ReturnType<typeof userEvent.setup>;

/** The two seeded names in the order the screen lists them. */
async function order(scope: HTMLElement, kind: 'Pets' | 'Books') {
  const found = await within(scope).findAllByText(new RegExp(`^(Zulu|Alpha) ${kind}$`));
  return found.map((element) => element.textContent);
}

/** Renders `path`, reads with `read`, then again after a reload of the same database. */
async function twice(
  path: string,
  read: (user: User) => Promise<unknown>,
  expected: unknown,
  seed: readonly Statement[] = SEED,
) {
  const app = keptStart(seed);
  for (const load of ['first load', 'reload']) {
    renderApp({ path, start: app.start });
    expect(await read(userEvent.setup()), load).toEqual(expected);
    cleanup();
  }
}

const inDialog = async (name: string) => within(await screen.findByRole('dialog', { name }));

describe('Categories with one stored position', () => {
  it('seeds equal positions, stored zz first', async () => {
    const app = keptStart(SEED);
    await app.start();
    const stored = (table: string, prefix: string) =>
      app.query(`SELECT id, sort_order FROM ${table} WHERE id LIKE '${prefix}-%' ORDER BY rowid`);
    expect(await stored('categories', 'x')).toEqual([
      { id: 'x-zz', sort_order: 20 },
      { id: 'x-aa', sort_order: 20 },
    ]);
    expect(await stored('books', 'bk')).toEqual([
      { id: 'bk-zz', sort_order: 5 },
      { id: 'bk-aa', sort_order: 5 },
    ]);
  });

  it('lists them by id on the Category list', async () => {
    await twice(
      '/settings/categories',
      async () => order(await screen.findByRole('main'), 'Pets'),
      CATEGORIES,
    );
  });

  it('lists them by id in the parent picker', async () => {
    await twice(
      '/settings/categories/new',
      async (user) => {
        const editor = await inDialog('New category');
        await user.click(await editor.findByRole('radio', { name: 'Subcategory' }));
        await user.click(await screen.findByRole('button', { name: /Parent category/ }));
        return order(await screen.findByRole('dialog', { name: 'Select parent category' }), 'Pets');
      },
      CATEGORIES,
    );
  });

  it('lists them by id in the Budget Category choice', async () => {
    await twice(
      '/plan/budgets/new',
      async (user) => {
        const dialog = await screen.findByRole('dialog', { name: 'New budget' });
        await user.click(await within(dialog).findByRole('radio', { name: 'Only selected' }));
        return order(dialog, 'Pets');
      },
      CATEGORIES,
    );
  });

  it('lists them by id on the Category limits page', async () => {
    await twice('/plan/budgets/food/limits', () => order(document.body, 'Pets'), CATEGORIES);
  });

  it('lists them by id in the Entries filter panel', async () => {
    await twice(
      '/entries',
      async (user) => {
        await screen.findByRole('button', { name: /Lunch/ });
        await user.click(screen.getByRole('button', { name: 'More filters' }));
        await screen.findByRole('checkbox', { name: 'Zulu Pets' });
        return order(screen.getByRole('dialog'), 'Pets');
      },
      CATEGORIES,
    );
  });

  it('lists Expense before Income and by id in Summary category chips', async () => {
    await twice(
      '/reports/summary',
      async () => {
        const group = await screen.findByRole('group', { name: 'Categories' });
        const re = /^(Zulu|Alpha) (Pets|Bonus)$/;
        return (await within(group).findAllByRole('button', { name: re })).map(
          (b) => b.textContent,
        );
      },
      SUMMARY_CATEGORIES,
    );
  });

  it('lists them by id in the Watch categories dialog', async () => {
    await twice(
      '/plan/budgets/food/history',
      async (user) => {
        await user.click(await screen.findByRole('button', { name: 'Watch categories' }));
        return order(await screen.findByRole('dialog', { name: 'Watch categories' }), 'Pets');
      },
      CATEGORIES,
    );
  });

  it('lists empty limited Subcategories by id in the Budget breakdown', async () => {
    await twice(
      '/plan/budgets/food',
      async (user) => {
        const region = within(await screen.findByRole('region', { name: 'Category breakdown' }));
        const showSubs = region.queryByRole('button', { name: 'Show subcategories' });
        if (showSubs) await user.click(showSubs);
        const showEmpty = region.queryByRole('button', { name: /empty categor.* with limits/ });
        if (showEmpty) await user.click(showEmpty);
        const list = within(await region.findByRole('list'));
        return (await list.findAllByText(/^(Zulu|Alpha) Treats$/)).map((el) => el.textContent);
      },
      SUBS,
      SUB_LIMIT_SEED,
    );
  });
});

describe('Books with one stored position', () => {
  it('lists Home, then by id on the Books page', async () => {
    await twice(
      '/settings/books',
      async () => {
        const main = within(await screen.findByRole('main'));
        await main.findByText('Zulu Books');
        return main.getAllByRole('listitem').map((item) => item.textContent);
      },
      ['HomeBuilt in', ...BOOKS],
    );
  });

  it('lists them by id in the Book switcher', async () => {
    await twice(
      '/overview',
      async (user) => {
        await user.click(await screen.findByRole('radio', { name: 'Business' }));
        const items = await screen.findAllByRole('menuitemradio');
        return items.map((item) => item.textContent);
      },
      ['All business Books', ...BOOKS],
    );
  });

  it('lists Home, then by id in the Book picker', async () => {
    await twice(
      '/entries/new',
      async (user) => {
        const editor = await inDialog('New entry');
        await user.click(await editor.findByRole('combobox', { name: 'Book' }));
        const options = await screen.findAllByRole('option');
        return options.map((option) => option.textContent);
      },
      ['Home', ...BOOKS],
    );
  });

  it('lists Home, then by id in the report Book filter', async () => {
    await twice(
      '/reports/custom',
      async () => {
        const group = await screen.findByRole('group', { name: 'Books' });
        return within(group)
          .getAllByRole('checkbox')
          .map((box) => box.closest('label')?.textContent);
      },
      ['All books', 'Home', 'Business', ...BOOKS],
    );
  });
});
