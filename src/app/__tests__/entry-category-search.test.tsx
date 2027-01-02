/** The search in the Category choice of the Entry form, for a person without a business Book (#987). */
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { cleanup, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { choice, entryForm, FULL_PERSON, onToday, openApp } from './helpers/category-picker';
import { reopened, ROWS, saveOne } from './helpers/entry-category-save';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const FIRST = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
];
const INSURANCE = [
  'Insurance',
  'Home insurance, in Housing',
  'Health insurance, in Health',
  'Car insurance, in Car',
  'Travel insurance, in Travel',
  'Pet insurance, in Pets',
  'Life insurance, in Insurance',
  'Disability or illness insurance, in Insurance',
  'Long-term care insurance, in Insurance',
  'Other insurance, in Insurance',
];
const DENTIST = 'Dentist, in Health';

async function newEntry(from?: string) {
  const app = openApp('/entries/new', FULL_PERSON, from);
  const form = await entryForm();
  return { app, form, category: choice(form) };
}

const formGone = () =>
  waitFor(() => {
    expect(screen.queryByRole('dialog', { name: 'New entry' })).not.toBeInTheDocument();
  });

describe('Searching a Category in the Entry form', () => {
  it('shows the matches while typing and the first choices again when emptied (R1)', async () => {
    const { app, category } = await newEntry();
    expect(category.shown()).toEqual(FIRST);

    await app.user.type(category.field(), 'dentist');
    expect(category.shown()).toEqual([DENTIST, 'Not sure']);

    await app.user.clear(category.field());
    expect(category.shown()).toEqual(FIRST);
  });

  it('reads a Subcategory with its Category, a main Category by its name alone (R5)', async () => {
    const { app, category } = await newEntry();

    await app.user.type(category.field(), 'dentist');
    expect(category.button(DENTIST)).toHaveTextContent('in Health');

    await app.user.clear(category.field());
    await app.user.type(category.field(), 'insurance');
    expect(category.button('Insurance')).toHaveAccessibleName('Insurance');
    expect(category.button('Insurance')).not.toHaveTextContent(/\bin /);
  });

  it('shows 8 of 10 matches, then all of them after "Show all 10 matches" (R7, R8)', async () => {
    const { app, category } = await newEntry();
    await app.user.type(category.field(), 'insurance');

    expect(category.status()).toBe('10 categories found');
    const first = category.shown();
    expect(first.slice(8)).toEqual(['Show all 10 matches', 'Not sure']);
    expect(INSURANCE).toEqual(expect.arrayContaining(first.slice(0, 8)));

    await app.user.click(category.button('Show all 10 matches'));
    const all = category.shown();
    expect(all).toHaveLength(11);
    expect(all).toEqual(expect.arrayContaining(INSURANCE));
    expect(all.at(-1)).toBe('Not sure');
  });

  it.each([
    ['dentist', '1 category found', 2],
    ['gift', '4 categories found', 5],
    ['downtown', 'No categories found', 1],
  ])('says for "%s": %s, not counting "Not sure" (R8)', async (text, said, rows) => {
    const { app, category } = await newEntry();

    await app.user.type(category.field(), text);

    expect(category.status()).toBe(said);
    expect(category.shown()).toHaveLength(rows);
    expect(category.shown().at(-1)).toBe('Not sure');
  });

  it.each([
    ['Expense', 'salary', 'No categories found under Expense. There are matches under Income.'],
    ['Income', 'haircut', 'No categories found under Income. There are matches under Expense.'],
  ])('under %s says where "%s" is found and stays there (R9)', async (kind, text, line) => {
    const { app, form, category } = await newEntry();
    await app.user.click(within(form).getByRole('tab', { name: kind }));

    await app.user.type(category.field(), text);

    expect(
      await within(within(form).getByRole('group', { name: 'Category' })).findByText(line),
    ).toBeInTheDocument();
    expect(within(form).getByRole('tab', { name: kind })).toHaveAttribute('aria-selected', 'true');
  });

  it('does not save the form on Enter in the field (R10)', async () => {
    const { app, form, category } = await newEntry();
    await app.user.type(within(form).getByLabelText('Amount'), '12');
    await app.user.click(category.button('Groceries'));

    await app.user.type(category.field(), 'dentist{Enter}');
    await vi.advanceTimersByTimeAsync(500);

    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeInTheDocument();
    expect(await app.query(ROWS)).toEqual([]);
    expect(await saveOne(app, form)).toMatchObject({ category_id: 'cat-groceries' });
  });

  it('empties the field on Escape and closes the form on the next one (R10)', async () => {
    const { app, category } = await newEntry();
    await app.user.type(category.field(), 'dentist');

    await app.user.keyboard('{Escape}');
    expect(category.field()).toHaveValue('');
    expect(screen.getByRole('dialog', { name: 'New entry' })).toBeInTheDocument();

    await app.user.keyboard('{Escape}');
    await formGone();
  });

  it('leaves on Back without asking after typed text, and asks after a pick (R6)', async () => {
    const typed = await newEntry('/entries');
    await typed.app.user.type(typed.category.field(), 'dentist');
    await typed.app.back();
    await formGone();
    expect(screen.queryByText('Discard changes?')).not.toBeInTheDocument();
    cleanup();

    const picked = await newEntry('/entries');
    await picked.app.user.type(picked.category.field(), 'dentist');
    await picked.app.user.click(picked.category.button(DENTIST));
    await picked.app.back();
    expect(await screen.findByText('Discard changes?')).toBeInTheDocument();
  });

  it('has an empty field and no choice after a Reload with typed text (R1)', async () => {
    const { app, category } = await newEntry();
    await app.user.type(category.field(), 'dentist');

    app.reload();
    const after = choice(await entryForm());

    expect(after.field()).toHaveValue('');
    expect(after.chosen()).toEqual([]);
    expect(after.shown()).toEqual(FIRST);
  });
});

describe('One tap on a Subcategory match', () => {
  it('sets both, changes nothing else, and saves what was tapped (R6)', async () => {
    const { app, form, category } = await newEntry();
    const field = (label: string) => within(form).getByLabelText(label);
    await app.user.type(field('Amount'), '12.50');
    await app.user.click(within(form).getByRole('button', { name: 'Yesterday' }));
    await app.user.type(field('Title (optional)'), 'Cleaning');
    await app.user.click(within(form).getByRole('button', { name: 'More options' }));
    await app.user.type(field('Note (optional)'), 'Molar');

    await app.user.type(category.field(), 'dentist');
    await app.user.click(category.button(DENTIST));

    expect(category.field()).toHaveValue('');
    expect(category.chosen()).toEqual(['Health']);
    expect(category.chosenSubcategory()).toEqual(['Dentist']);
    expect(category.button('Health')).toHaveFocus();
    expect(field('Amount')).toHaveValue('12.50');
    expect(field('Title (optional)')).toHaveValue('Cleaning');
    expect(field('Note (optional)')).toHaveValue('Molar');
    expect(within(form).getByRole('button', { name: 'Yesterday' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    expect(within(form).getByRole('combobox', { name: 'Account' })).toHaveTextContent('Cash');

    const row = await saveOne(app, form);
    expect(row).toMatchObject({
      category_id: 'cat-health',
      subcategory_id: 'cat-health-dentist',
      amount: 1250,
      occurred_on: '2027-01-01',
      title: 'Cleaning',
      note: 'Molar',
      account_id: 'default',
      book_id: 'home',
    });

    const after = await reopened(app, row.id);
    expect(after.chosen()).toEqual(['Health']);
    expect(after.chosenSubcategory()).toEqual(['Dentist']);
  });

  it('replaces the Subcategory of the Category already chosen (R6)', async () => {
    const stored = testEntry({
      categoryId: 'cat-health' as CategoryId,
      subcategoryId: 'cat-health-doctor' as CategoryId,
      title: 'Checkup',
    });
    const app = openApp('/entries/entry-1', [...FULL_PERSON, ...entrySeed([stored])]);
    const form = await entryForm('Edit entry');
    const category = choice(form);
    expect(category.chosenSubcategory()).toEqual(['Doctor']);

    await app.user.type(category.field(), 'dentist');
    await app.user.click(category.button(DENTIST));

    expect(category.field()).toHaveValue('');
    expect(category.chosen()).toEqual(['Health']);
    expect(category.chosenSubcategory()).toEqual(['Dentist']);
    expect(category.button('Health')).toHaveFocus();
    expect(within(form).getByLabelText('Amount')).toHaveValue('12.00');
    expect(within(form).getByLabelText('Title (optional)')).toHaveValue('Checkup');

    const row = await saveOne(app, form);
    expect(row).toMatchObject({
      category_id: 'cat-health',
      subcategory_id: 'cat-health-dentist',
      amount: 1200,
      occurred_on: '2026-12-12',
      account_id: 'default',
      book_id: 'home',
    });
    expect((await reopened(app, row.id)).chosenSubcategory()).toEqual(['Dentist']);
  });
});
