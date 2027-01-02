/** The first choices of the Entry form, for a person without a business Book (#987). */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  type App,
  choice,
  entryForm,
  FULL_PERSON,
  onToday,
  openApp,
  openMore,
  used,
} from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

/** The first 8 of the list. */
const FIRST_SEVEN = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
];
const FIRST = [...FIRST_SEVEN, 'Other Expense'];
/** What Pets in use does to them: it takes the last place of the fill. */
const WITH_PETS = [...FIRST_SEVEN, 'Pets'];

async function newEntry(seed: readonly Statement[]) {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  return { app, form, category: choice(form) };
}

async function pickInMore(app: App, form: HTMLElement, name: string) {
  const more = await openMore(app.user, form);
  await app.user.click(within(more).getByRole('button', { name }));
  await waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'Category' })).not.toBeInTheDocument();
  });
}

/** Saves one Pets Entry with "Save & add another", so the form stays open. */
async function saveOnePetsEntry() {
  const { app, form, category } = await newEntry(FULL_PERSON);
  expect(category.shown()).toEqual(FIRST);
  await app.user.type(within(form).getByLabelText('Amount'), '12');
  await pickInMore(app, form, 'Pets');
  await app.user.click(within(form).getByRole('button', { name: 'Save & add another' }));
  expect(await screen.findByText('Entry saved')).toBeInTheDocument();
  await waitFor(() => {
    expect(within(form).getByLabelText('Amount')).toHaveValue('');
  });
  expect(await app.query('SELECT category_id FROM entries')).toEqual([{ category_id: 'cat-pets' }]);
  return { app, form, category };
}

describe('the first choices of a new Entry', () => {
  it('are the first 8 of the list for a person with no Entries (R13)', async () => {
    const { category } = await newEntry(FULL_PERSON);

    expect(category.shown()).toEqual(FIRST);
  });

  it('are the ones used, filled up from the list, in the order of the list (R13)', async () => {
    const { category } = await newEntry([
      ...FULL_PERSON,
      ...used('cat-pets', 5),
      ...used('cat-travel', 3),
      ...used('cat-clothing', 1),
    ]);

    expect(category.shown()).toEqual([
      'Groceries',
      'Dining Out',
      'Bills and Utilities',
      'Housing',
      'Health',
      'Clothing',
      'Travel',
      'Pets',
    ]);
  });

  it('are the 8 most used when more than 8 are used (R13)', async () => {
    const { category } = await newEntry([
      ...FULL_PERSON,
      ...used('cat-pets', 10),
      ...used('cat-travel', 9),
      ...used('cat-clothing', 8),
      ...used('cat-transport', 7),
      ...used('cat-education', 6),
      ...used('cat-insurance', 5),
      ...used('cat-children', 4),
      ...used('cat-entertainment', 3),
      ...used('cat-groceries', 1),
    ]);

    expect(category.shown()).toEqual([
      'Clothing',
      'Transport',
      'Travel',
      'Entertainment',
      'Children',
      'Pets',
      'Education',
      'Insurance',
    ]);
  });

  it('count an Entry of 3 January 2026 and not one of 2 January 2026 (R13)', async () => {
    const { category } = await newEntry([
      ...FULL_PERSON,
      ...used('cat-pets', 1, '2026-01-03'),
      ...used('cat-travel', 1, '2026-01-02'),
    ]);

    expect(category.shown()).toEqual(WITH_PETS);
  });

  it('put a chosen Category that is not among them last (R13, R14)', async () => {
    const { app, form, category } = await newEntry([...FULL_PERSON, ...used('cat-pets', 1)]);

    await pickInMore(app, form, 'House and Garden');

    expect(category.shown()).toEqual([...WITH_PETS, 'House and Garden']);
    expect(category.chosen()).toEqual(['House and Garden']);
  });

  it('show the emoji of a Category that has one in its chip (R17)', async () => {
    const { form } = await newEntry([
      ...FULL_PERSON,
      { sql: "UPDATE categories SET emoji = '🥕' WHERE id = 'cat-groceries'", params: [] },
    ]);
    const group = within(form).getByRole('group', { name: 'Category' });

    expect(within(group).getByRole('button', { name: /Groceries/ })).toHaveTextContent('🥕');
    expect(within(group).getByRole('button', { name: /Dining Out/ })).not.toHaveTextContent('🥕');
  });
});

describe('the first choices while an Entry form stays open', () => {
  it('stay after "Save & add another" and follow in the next form (R14)', async () => {
    const { app, form, category } = await saveOnePetsEntry();
    // Long enough for a fresh count to arrive, if the open form asked for one.
    await vi.advanceTimersByTimeAsync(1000);
    expect(category.shown().slice(0, 8)).toEqual(FIRST);

    await app.user.click(within(form).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
    });
    await app.go('/entries/new');

    expect(choice(await entryForm()).shown()).toEqual(WITH_PETS);
  });

  it('are those of the other Kind after a change of Kind, and the same again after going back (R14)', async () => {
    const { app, form, category } = await newEntry([...FULL_PERSON, ...used('cat-pets', 1)]);
    expect(category.shown()).toEqual(WITH_PETS);

    await app.user.click(within(form).getByRole('tab', { name: 'Income' }));
    await waitFor(() => {
      expect(category.shown()).toEqual([
        'Salary',
        'Pension and Retirement',
        'Government Benefits',
        'Business Income',
        'Savings and Investments',
        'Rental Income',
        'Family and Gifts',
        'Other Income',
      ]);
    });
    await app.user.click(within(form).getByRole('tab', { name: 'Expense' }));

    await waitFor(() => {
      expect(category.shown()).toEqual(WITH_PETS);
    });
  });
});

describe('the first choices of a stored Entry', () => {
  it('show its Category last, though it is not used in the last 12 months (R13)', async () => {
    const old = testEntry({
      id: 'old-entry' as EntryId,
      categoryId: 'cat-house-and-garden' as CategoryId,
      occurredOn: '2020-05-01' as CivilDate,
    });
    openApp('/entries/old-entry', [...FULL_PERSON, ...used('cat-pets', 1), ...entrySeed([old])]);

    const category = choice(await entryForm('Edit entry'));

    expect(category.shown()).toEqual([...WITH_PETS, 'House and Garden']);
    expect(category.chosen()).toEqual(['House and Garden']);
  });
});
