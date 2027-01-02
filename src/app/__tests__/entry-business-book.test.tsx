/** The Category choice of an Expense in a business Book (R23, #987). Today is 2 January 2027. */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  ADVERTISING,
  ALL_EXPENSE,
  archiveStudio,
  BUSINESS,
  INCOME_FIRST,
  inMore,
  pickInMore,
  searched,
  USUAL,
  WITH_SHOP,
} from './helpers/business-costs';
import {
  type App,
  choice,
  entryForm,
  FULL_PERSON,
  OLD_PERSON,
  onToday,
  openApp,
  STUDIO,
  WITH_STUDIO,
} from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const SEED = [...FULL_PERSON, ...WITH_STUDIO];

async function newEntry(seed: readonly Statement[] = SEED) {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  return { app, form, category: choice(form) };
}

async function chooseBook(app: App, form: HTMLElement, name: string) {
  await app.user.click(within(form).getByRole('combobox', { name: 'Book' }));
  await app.user.click(await screen.findByRole('option', { name }));
}

const shows = (read: () => unknown, names: string[]) =>
  waitFor(() => {
    expect(read()).toEqual(names);
  });

const stored = (app: App) => app.query('SELECT category_id, subcategory_id, book_id FROM entries');

async function save(app: App, form: HTMLElement) {
  await app.user.click(within(form).getByRole('button', { name: 'Save' }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: /entry$/ })).toBeNull();
  });
}

/** Opens the only stored Entry again after a fresh start of the page. */
async function reopen(app: App) {
  const [row] = await app.query('SELECT id FROM entries');
  app.reload(`/entries/${String(row?.id)}`);
  return choice(await entryForm('Edit entry'));
}

/** One stored Expense of the Book Studio; the Book is archived afterwards. */
const inArchivedStudio = (category: string, subcategory: string | null): Statement[] => [
  ...SEED,
  ...entrySeed([
    testEntry({
      id: 'e1' as EntryId,
      title: 'Flyers',
      bookId: STUDIO,
      categoryId: category as CategoryId,
      subcategoryId: subcategory as CategoryId | null,
    }),
  ]),
  archiveStudio,
];

describe('an Expense in the Book Studio', () => {
  it('shows only "Business Costs" and "More", and a pick in "More" is stored (R23)', async () => {
    const { app, form, category } = await newEntry();
    await chooseBook(app, form, 'Studio');
    await shows(category.shown, ['Business Costs']);
    expect(category.button('More')).toBeVisible();
    expect(await inMore(app.user, form)).toEqual(ALL_EXPENSE);
    await pickInMore(app.user, form, 'Travel');
    await shows(category.shown, ['Business Costs', 'Travel']);
    expect(category.chosen()).toEqual(['Travel']);
    await app.user.type(within(form).getByLabelText('Amount'), '12');
    await save(app, form);
    expect(await stored(app)).toEqual([
      { category_id: 'cat-travel', subcategory_id: null, book_id: 'studio' },
    ]);
    const again = await reopen(app);
    expect(again.chosen()).toEqual(['Travel']);
    expect(again.shown()).toEqual(['Business Costs', 'Travel']);
  });

  it('keeps a Category chosen at Home when the Book changes to Studio and back (R23, R14)', async () => {
    const { app, form, category } = await newEntry();
    expect(category.shown()).toEqual(USUAL);
    await app.user.click(category.button('Groceries'));
    await chooseBook(app, form, 'Studio');
    await shows(category.shown, ['Business Costs', 'Groceries']);
    expect(category.chosen()).toEqual(['Groceries']);
    await chooseBook(app, form, 'Home');
    await shows(category.shown, USUAL);
    expect(category.chosen()).toEqual(['Groceries']);
    await chooseBook(app, form, 'Studio');
    await pickInMore(app.user, form, 'Travel');
    await chooseBook(app, form, 'Home');
    await shows(category.shown, [...USUAL, 'Travel']);
    expect(category.chosen()).toEqual(['Travel']);
  });

  it('shows the usual first choices of Income under Income (R23)', async () => {
    const { app, form, category } = await newEntry();
    await chooseBook(app, form, 'Studio');
    await shows(category.shown, ['Business Costs']);
    await app.user.click(within(form).getByRole('tab', { name: 'Income' }));
    await shows(category.shown, INCOME_FIRST);
  });

  it('shows the usual first choices when Business Costs is archived (R23)', async () => {
    const { app, form, category } = await newEntry([
      ...SEED,
      { sql: 'UPDATE categories SET is_archived = 1 WHERE id = ?', params: [BUSINESS] },
    ]);
    await chooseBook(app, form, 'Studio');
    await waitFor(() => {
      expect(within(form).getByRole('combobox', { name: 'Book' })).toHaveTextContent('Studio');
    });
    await shows(category.shown, USUAL);
  });

  it('stores a Subcategory of Business Costs found in the search, and shows it after a Reload (R6, R23)', async () => {
    const { app, form, category } = await newEntry();
    await chooseBook(app, form, 'Studio');
    await searched(app.user, category, 'advertising');
    await app.user.click(category.button('Advertising, in Business Costs'));
    expect(category.chosen()).toEqual(['Business Costs']);
    expect(category.chosenSubcategory()).toEqual(['Advertising']);
    await app.user.type(within(form).getByLabelText('Amount'), '12');
    await save(app, form);
    expect(await stored(app)).toEqual([
      { category_id: BUSINESS, subcategory_id: ADVERTISING, book_id: 'studio' },
    ]);
    const again = await reopen(app);
    expect(again.chosen()).toEqual(['Business Costs']);
    expect(again.chosenSubcategory()).toEqual(['Advertising']);
  });
});

describe('a person with the old 12 and a business Book', () => {
  it('keeps the first choices of Home in Studio, and a pick is stored there (R23, R13)', async () => {
    const { app, form, category } = await newEntry([...OLD_PERSON, ...WITH_STUDIO]);
    const atHome = category.shown();
    expect(atHome).toContain('Groceries');

    await chooseBook(app, form, 'Studio');
    await waitFor(() => {
      expect(within(form).getByRole('combobox', { name: 'Book' })).toHaveTextContent('Studio');
    });
    expect(category.shown()).toEqual(atHome);

    await app.user.click(category.button('Groceries'));
    await app.user.type(within(form).getByLabelText('Amount'), '12');
    await save(app, form);
    expect(await stored(app)).toEqual([
      { category_id: 'cat-groceries', subcategory_id: null, book_id: 'studio' },
    ]);
    expect((await reopen(app)).chosen()).toEqual(['Groceries']);
  });
});

describe('an old Entry of a Book that is archived later', () => {
  it('still shows Business Costs and its Subcategory, and keeps them on Save (R22, R23)', async () => {
    const app = openApp('/entries/e1', inArchivedStudio(BUSINESS, ADVERTISING));
    const form = await entryForm('Edit entry');
    const category = choice(form);
    expect(category.chosen()).toEqual(['Business Costs']);
    expect(category.chosenSubcategory()).toEqual(['Advertising']);
    await app.user.type(within(form).getByDisplayValue('Flyers'), ' May');
    await save(app, form);
    expect(await app.query('SELECT title, category_id, subcategory_id FROM entries')).toEqual([
      { title: 'Flyers May', category_id: BUSINESS, subcategory_id: ADVERTISING },
    ]);
    const again = await reopen(app);
    expect(again.chosen()).toEqual(['Business Costs']);
    expect(again.chosenSubcategory()).toEqual(['Advertising']);
  });

  it('gets Business Costs and the chosen one while another business Book is active (R23)', async () => {
    openApp('/entries/e1', [...inArchivedStudio('cat-travel', null), ...WITH_SHOP]);
    const category = choice(await entryForm('Edit entry'));
    await shows(category.shown, ['Business Costs', 'Travel']);
    expect(category.chosen()).toEqual(['Travel']);
  });
});
