/** "Not sure" and "More" in the Entry form, for a person without a business Book (#987). */
import type { Statement } from '@/db';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  choice,
  entryForm,
  FULL_PERSON,
  OLD_PERSON,
  onToday,
  openApp,
  openMore,
} from './helpers/category-picker';
import { reopened, rowsIn, saveOne } from './helpers/entry-category-save';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const EXPENSES = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
  'House and Garden',
  'Personal Care',
  'Clothing',
  'Transport',
  'Travel',
  'Entertainment',
  'Hobbies and Sports',
  'Children',
  'Pets',
  'Education',
  'Gifts and Giving',
  'Insurance',
  'Bank, Tax and Legal',
];
const INCOMES = [
  'Salary',
  'Pension and Retirement',
  'Government Benefits',
  'Business Income',
  'Savings and Investments',
  'Rental Income',
  'Family and Gifts',
  'Other Income',
];

const archived = (...ids: string[]): Statement[] =>
  ids.map((id) => ({ sql: 'UPDATE categories SET is_archived = 1 WHERE id = ?', params: [id] }));

async function newEntry(seed: readonly Statement[], kind: 'Expense' | 'Income' = 'Expense') {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  await app.user.type(within(form).getByLabelText('Amount'), '12');
  await app.user.click(within(form).getByRole('tab', { name: kind }));
  return { app, form, category: choice(form) };
}

const FULL_ROWS = [
  ['Expense', 'cat-other-expense', 'Other Expense'],
  ['Income', 'cat-other-income', 'Other Income'],
] as const;

describe('"Not sure" for a person with the full list', () => {
  it('is the last row of a result (R12)', async () => {
    const { app, category } = await newEntry(FULL_PERSON);

    await app.user.type(category.field(), 'dentist');

    expect(category.shown()).toEqual(['Dentist, in Health', 'Not sure']);
  });

  it.each(FULL_ROWS)(
    'under %s saves the Subcategory "Not sure" with its Category (R12)',
    async (kind, main, name) => {
      const { app, form, category } = await newEntry(FULL_PERSON, kind);
      await app.user.type(category.field(), 'downtown');
      expect(category.shown()).toEqual(['Not sure']);

      await app.user.click(category.button('Not sure'));

      const row = await saveOne(app, form);
      expect(row).toMatchObject({ category_id: main, subcategory_id: `${main}-not-sure` });
      const after = await reopened(app, row.id);
      expect(after.chosen()).toEqual([name]);
      expect(after.chosenSubcategory()).toEqual(['Not sure']);
    },
  );

  it('offers "Other Expense" when the Subcategory "Not sure" is archived (R12)', async () => {
    const seed = [...FULL_PERSON, ...archived('cat-other-expense-not-sure')];
    const { app, form, category } = await newEntry(seed);
    await app.user.type(category.field(), 'downtown');
    expect(category.shown()).toEqual(['Not sure, use Other Expense']);

    await app.user.click(category.button('Not sure, use Other Expense'));

    expect(await saveOne(app, form)).toMatchObject({
      category_id: 'cat-other-expense',
      subcategory_id: null,
    });
  });
});

describe('"Not sure" for a person with the old 12', () => {
  it.each([
    ['Expense', 'haircut', 'cat-other-expense', 'Other Expense'],
    ['Income', 'downtown', 'cat-other-income', 'Other Income'],
  ] as const)(
    'under %s is all that "%s" finds and saves the Other one (R11, R12)',
    async (kind, text, main, name) => {
      const { app, form, category } = await newEntry(OLD_PERSON, kind);
      await app.user.type(category.field(), text);
      expect(category.status()).toBe('No categories found');
      expect(category.shown()).toEqual([`Not sure, use ${name}`]);

      await app.user.click(category.button(`Not sure, use ${name}`));

      const row = await saveOne(app, form);
      expect(row).toMatchObject({ category_id: main, subcategory_id: null });
      expect((await reopened(app, row.id)).chosen()).toEqual([name]);
    },
  );

  it('is the last row of a result and of "More" (R12)', async () => {
    const { app, form, category } = await newEntry(OLD_PERSON);
    await app.user.type(category.field(), 'dentist');
    expect(category.shown()).toEqual(['Health', 'Not sure, use Other Expense']);

    await app.user.clear(category.field());
    const more = await openMore(app.user, form);

    expect(rowsIn(more).at(-2)).toBe('Other Expense');
    expect(rowsIn(more).at(-1)).toBe('Not sure, use Other Expense');
  });

  it.each([
    ['old 12', OLD_PERSON, ['cat-other-expense'], 'Health'],
    [
      'full list',
      FULL_PERSON,
      ['cat-other-expense', 'cat-other-expense-not-sure'],
      'Dentist, in Health',
    ],
  ] as const)(
    'has no row once Other Expense is archived, with the %s (R12)',
    async (_, person, ids, match) => {
      const { app, form, category } = await newEntry([...person, ...archived(...ids)]);
      await app.user.type(category.field(), 'dentist');
      expect(category.shown()).toEqual([match]);

      await app.user.clear(category.field());
      const more = await openMore(app.user, form);

      expect(rowsIn(more)).toContain('Health');
      expect(rowsIn(more).filter((row) => row.startsWith('Not sure'))).toEqual([]);
    },
  );
});

describe('"More" in the Entry form', () => {
  it.each([
    ['Expense', EXPENSES],
    ['Income', INCOMES],
  ] as const)(
    'lists every %s Category in the order of the list, "Not sure" last (R12, R15)',
    async (kind, names) => {
      const { app, form } = await newEntry(FULL_PERSON, kind);

      const more = await openMore(app.user, form);

      expect(rowsIn(more)).toEqual([...names, 'Not sure']);
    },
  );

  it('saves "Not sure" picked there (R12, R15)', async () => {
    const { app, form } = await newEntry(FULL_PERSON);
    const more = await openMore(app.user, form);

    await app.user.click(within(more).getByRole('button', { name: 'Not sure' }));

    expect(await saveOne(app, form)).toMatchObject({
      category_id: 'cat-other-expense',
      subcategory_id: 'cat-other-expense-not-sure',
    });
  });

  it('saves a main Category picked there and shows it after a Reload (R15)', async () => {
    const { app, form, category } = await newEntry(FULL_PERSON);
    const more = await openMore(app.user, form);

    await app.user.click(within(more).getByRole('button', { name: 'Pets' }));

    expect(category.chosen()).toEqual(['Pets']);
    const row = await saveOne(app, form);
    expect(row).toMatchObject({ category_id: 'cat-pets', subcategory_id: null });
    expect((await reopened(app, row.id)).chosen()).toEqual(['Pets']);
  });

  it('empties its search on Escape and closes alone on the next one (R10, R15)', async () => {
    const { app, form } = await newEntry(FULL_PERSON);
    const more = await openMore(app.user, form);
    const field = within(more).getByRole('searchbox', { name: 'Search categories' });
    await app.user.type(field, 'haircut');

    await app.user.keyboard('{Escape}');
    expect(field).toHaveValue('');
    expect(more).toBeInTheDocument();

    await app.user.keyboard('{Escape}');
    await waitFor(() => {
      expect(more).not.toBeInTheDocument();
    });
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
  });

  it('has the same search, and saves a Subcategory found in it (R6, R15)', async () => {
    const { app, form, category } = await newEntry(FULL_PERSON);
    const more = await openMore(app.user, form);
    await app.user.type(
      within(more).getByRole('searchbox', { name: 'Search categories' }),
      'haircut',
    );
    expect(within(more).getByRole('status')).toHaveTextContent('1 category found');
    expect(rowsIn(more)).toEqual(['Haircut and salon, in Personal Care', 'Not sure']);

    await app.user.click(
      within(more).getByRole('button', { name: 'Haircut and salon, in Personal Care' }),
    );

    expect(category.chosen()).toEqual(['Personal Care']);
    expect(category.chosenSubcategory()).toEqual(['Haircut and salon']);
    const row = await saveOne(app, form);
    expect(row).toMatchObject({
      category_id: 'cat-personal-care',
      subcategory_id: 'cat-personal-care-haircut-and-salon',
    });
    const after = await reopened(app, row.id);
    expect(after.chosen()).toEqual(['Personal Care']);
    expect(after.chosenSubcategory()).toEqual(['Haircut and salon']);
  });
});
