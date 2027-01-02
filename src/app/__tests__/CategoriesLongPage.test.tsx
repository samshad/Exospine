import type { Statement } from '@/db';
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

import { FULL_PERSON, onToday, openApp } from './helpers/category-picker';
import { keptStart } from './helpers/kept-start';
import { ONBOARDED, renderApp } from './helpers/render-app';

type Category = ReturnType<typeof testCategory>;
type Kind = 'expense' | 'income';

const id = (text: string) => text as CategoryId;

function group(
  key: string,
  kind: Kind,
  order: number,
  name: string,
  subs: readonly string[],
): Category[] {
  return [
    testCategory({ id: id(key), kind, sortOrder: order, name }),
    ...subs.map((sub, i) =>
      testCategory({
        id: id(`${key}-${String(i + 1)}`),
        kind,
        parentId: id(key),
        sortOrder: i,
        name: sub,
      }),
    ),
  ];
}

const oldCategory = (key: string, kind: Kind, order: number, name: string): Category =>
  testCategory({ id: id(key), kind, sortOrder: order, name, isArchived: true });

const seedFor = (...categories: Category[][]): Statement[] => [
  ...ONBOARDED,
  { sql: 'DELETE FROM categories' },
  ...categorySeed(categories.flat()),
];

const FOOD = ['Groceries', 'Café', 'Bakery', 'Takeaway', 'Lunch', 'Dinner', 'Snacks'];
const HOME = ['Rent', 'Power', 'Water', 'Gas', 'Internet', 'Insurance', 'Repairs'];
const WAGE = [
  'Bonus',
  'Commission',
  'Overtime',
  'Tips',
  'Wages',
  'Back pay',
  'Allowance',
  'Stipend',
];
const GIFT = ['Birthday', 'Wedding', 'Holiday', 'Charity', 'Other'];
const GIFT4 = ['Birthday', 'Wedding', 'Holiday', 'Charity'];
const PAGE30_ROWS = ['Meals', ...FOOD, 'Home', ...HOME, 'Wage', ...WAGE, 'Gift', ...GIFT4];
const OPENED_FOOD = ['Food', ...FOOD, 'Home', 'Salary', 'Gifts'];
const SHOW31 = [
  'Show 7 subcategories',
  'Show 7 subcategories',
  'Show 8 subcategories',
  'Show 5 subcategories',
];
const SHOW_REST = ['Show 7 subcategories', 'Show 8 subcategories', 'Show 5 subcategories'];

const page30 = (prefix: string): Statement[] =>
  seedFor(
    group(`${prefix}-meals`, 'expense', 0, 'Meals', FOOD),
    group(`${prefix}-home`, 'expense', 1, 'Home', HOME),
    group(`${prefix}-wage`, 'income', 0, 'Wage', WAGE),
    group(`${prefix}-gift`, 'income', 1, 'Gift', GIFT4),
  );

const page31 = (prefix: string): Statement[] =>
  seedFor(
    group(`${prefix}-food`, 'expense', 0, 'Food', FOOD),
    group(`${prefix}-home`, 'expense', 1, 'Home', HOME),
    group(`${prefix}-salary`, 'income', 0, 'Salary', WAGE),
    group(`${prefix}-gifts`, 'income', 1, 'Gifts', GIFT),
  );

const open = (seed: readonly Statement[]) => openApp('/settings/categories', seed);
const main = () => screen.getByRole('main');
const links = () =>
  within(main())
    .queryAllByRole('link')
    .map((link) => link.textContent)
    .filter((text) => text !== 'Suggested categories' && text !== 'New category');
const headings = () =>
  within(main())
    .queryAllByRole('heading', { level: 2 })
    .map((heading) => heading.textContent);
const showButtons = () =>
  within(main())
    .queryAllByRole('button', { name: /^Show \d+ subcategor(y|ies)$/ })
    .map((button) => button.textContent);
const rowOf = (name: string) => screen.getByRole('link', { name }).closest('li') as HTMLElement;
const searchField = () => screen.getByRole('searchbox', { name: 'Search categories' });
const noSearch = () => {
  expect(screen.queryByRole('searchbox', { name: 'Search categories' })).not.toBeInTheDocument();
};

onToday();

describe('R33: the Categories page with a long list', () => {
  it('leaves 30 rows fully in view, with no Search categories field and no Show button', async () => {
    open(page30('t1'));
    await screen.findByRole('link', { name: 'Meals' });
    expect(links()).toEqual(PAGE30_ROWS);
    noSearch();
    expect(showButtons()).toEqual([]);
  });

  it('at 31 rows over both Kinds offers Search categories and closes every group behind its count', async () => {
    open(page31('t2'));
    await screen.findByRole('link', { name: 'Food' });
    expect(searchField()).toBeVisible();
    expect(links()).toEqual(['Food', 'Home', 'Salary', 'Gifts']);
    expect(showButtons()).toEqual(SHOW31);
  });

  it('does not count 5 archived rows, so 30 active rows stay fully in view', async () => {
    const archived = categorySeed([
      oldCategory('t3-old-a', 'expense', 10, 'Old A'),
      oldCategory('t3-old-b', 'expense', 11, 'Old B'),
      oldCategory('t3-old-c', 'expense', 12, 'Old C'),
      oldCategory('t3-old-d', 'income', 13, 'Old D'),
      oldCategory('t3-old-e', 'income', 14, 'Old E'),
    ]);
    open([...page30('t3'), ...archived]);
    await screen.findByRole('link', { name: 'Meals' });
    expect(screen.getByRole('button', { name: 'Archived (5)' })).toBeVisible();
    expect(links()).toEqual(PAGE30_ROWS);
    noSearch();
    expect(showButtons()).toEqual([]);
  });

  it('opens a group on Show, focuses its first Subcategory and leaves the other groups closed', async () => {
    const { user } = open(page31('t4'));
    await screen.findByRole('link', { name: 'Food' });
    expect(showButtons()).toEqual(SHOW31);
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Show 7 subcategories' }));
    expect(screen.getByRole('link', { name: 'Groceries' })).toHaveFocus();
    expect(links()).toEqual(OPENED_FOOD);
    expect(showButtons()).toEqual(SHOW_REST);
    expect(screen.queryByRole('link', { name: 'Rent' })).not.toBeInTheDocument();
  });

  it('shows only the matching Category when part of its name is typed', async () => {
    const { user } = open(page31('t5'));
    const field = await screen.findByRole('searchbox', { name: 'Search categories' });
    expect(links()).toEqual(['Food', 'Home', 'Salary', 'Gifts']);
    await user.type(field, 'Fo');
    expect(links()).toEqual(['Food']);
    expect(headings()).toEqual(['Expense']);
  });

  it('shows a matching Subcategory under its Category without a press on Show', async () => {
    const { user } = open(page31('t6'));
    const field = await screen.findByRole('searchbox', { name: 'Search categories' });
    await user.type(field, 'Rent');
    expect(links()).toEqual(['Home', 'Rent']);
    expect(within(rowOf('Home')).getByRole('link', { name: 'Rent' })).toBeVisible();
  });

  it('drops the Income heading and empty-Kind texts when only Expense matches', async () => {
    const { user } = open(page31('t7'));
    const field = await screen.findByRole('searchbox', { name: 'Search categories' });
    expect(headings()).toEqual(['Expense', 'Income']);
    await user.type(field, 'Fo');
    expect(headings()).toEqual(['Expense']);
    expect(screen.queryByRole('heading', { name: 'Income' })).not.toBeInTheDocument();
    expect(screen.queryByText('No expense categories yet.')).not.toBeInTheDocument();
    expect(screen.queryByText('No income categories yet.')).not.toBeInTheDocument();
  });

  it('says No categories found when nothing matches', async () => {
    const { user } = open(page31('t8'));
    const field = await screen.findByRole('searchbox', { name: 'Search categories' });
    expect(links()).toEqual(['Food', 'Home', 'Salary', 'Gifts']);
    await user.type(field, 'Zzz');
    expect(screen.getByText('No categories found')).toBeVisible();
    expect(links()).toEqual([]);
    expect(headings()).toEqual([]);
  });

  it('keeps an opened group open when a search is typed and cleared', async () => {
    const { user } = open(page31('t9'));
    const field = await screen.findByRole('searchbox', { name: 'Search categories' });
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Show 7 subcategories' }));
    expect(links()).toEqual(OPENED_FOOD);
    await user.type(field, 'Rent');
    expect(links()).toEqual(['Home', 'Rent']);
    await user.clear(field);
    expect(links()).toEqual(OPENED_FOOD);
  });

  it('keeps an opened group open after its Category was opened and closed without a change', async () => {
    const { user } = open(page31('t10'));
    await screen.findByRole('link', { name: 'Food' });
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Show 7 subcategories' }));
    expect(links()).toEqual(OPENED_FOOD);
    await user.click(screen.getByRole('link', { name: 'Food' }));
    const dialog = await screen.findByRole('dialog', { name: 'Edit category' });
    expect(within(dialog).getByLabelText('Category name')).toHaveValue('Food');
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit category' })).not.toBeInTheDocument();
    });
    expect(links()).toEqual(OPENED_FOOD);
  });

  it('after a reload has every group closed again and the search empty', async () => {
    const kept = keptStart(page31('t11'));
    const show = (historyKey: string) =>
      renderApp({ path: '/settings/categories', historyKey, start: kept.start });
    show('t11-before');
    const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
    await screen.findByRole('link', { name: 'Food' });
    await user.click(within(rowOf('Food')).getByRole('button', { name: 'Show 7 subcategories' }));
    expect(links()).toEqual(OPENED_FOOD);
    await user.type(searchField(), 'Rent');
    expect(searchField()).toHaveValue('Rent');
    expect(links()).toEqual(['Home', 'Rent']);
    cleanup();
    show('t11-after');
    await screen.findByRole('link', { name: 'Food' });
    expect(links()).toEqual(['Food', 'Home', 'Salary', 'Gifts']);
    expect(searchField()).toHaveValue('');
    expect(showButtons()).toEqual(SHOW31);
  });

  it('gives the full list Search categories, and finds Dentist under Health', async () => {
    const { user } = openApp('/settings/categories', FULL_PERSON);
    const field = await screen.findByRole('searchbox', { name: 'Search categories' });
    expect(field).toBeVisible();
    await user.type(field, 'Dentist');
    expect(links()).toEqual(['Health', 'Dentist']);
    const health = await screen.findByRole('link', { name: 'Health' });
    expect(
      within(health.closest('li') as HTMLElement).getByRole('link', { name: 'Dentist' }),
    ).toBeVisible();
    expect(headings()).toEqual(['Expense']);
  });
});
