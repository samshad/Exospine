/**
 * Business Costs is the only Expense Category left and there is no business Book: the Entry form
 * stores no Expense (R22, #987). Today is 2 January 2027.
 */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { inMore } from './helpers/business-costs';
import { type App, choice, FULL_PERSON, onToday, openApp } from './helpers/category-picker';
import { ROWS, saveOne } from './helpers/entry-category-save';
import { LONE, WITH_PETS } from './helpers/lone-business-costs';
import { dialog } from './helpers/main-category-only';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

/** A new Expense of 12 with its Category choice there. */
async function newExpense(app: App) {
  const form = await dialog('New entry');
  await app.user.type(await within(form).findByLabelText('Amount'), '12');
  await within(form).findByRole('searchbox', { name: 'Search categories' });
  return form;
}

describe('a new Expense with Business Costs the only Expense Category left', () => {
  it('offers none and stores nothing on Save; an Income is still stored (R22)', async () => {
    const app = openApp('/entries/new', [...FULL_PERSON, LONE]);
    const form = await newExpense(app);
    const category = choice(form);
    expect(category.chosen()).toEqual([]);
    expect(category.shown()).toEqual([]);
    expect(await inMore(app.user, form)).toEqual([]);
    await app.user.type(category.field(), 'Business Costs');
    await waitFor(() => {
      expect(category.status()).toContain('No categories found');
    });
    expect(category.shown()).toEqual([]);
    await app.user.clear(category.field());
    await app.user.click(within(form).getByRole('button', { name: 'Save' }));
    expect(await within(form).findByText('Choose a category')).toBeVisible();
    await new Promise((done) => setTimeout(done, 500));
    expect(await app.query(ROWS)).toEqual([]);
    await app.user.click(within(form).getByRole('tab', { name: 'Income' }));
    await app.user.click(choice(form).button('Salary'));
    expect(await saveOne(app, form)).toMatchObject({
      category_id: 'cat-salary',
      subcategory_id: null,
      amount: 1200,
    });
  });

  it('with Pets active too offers Pets, finds it and stores it (R22)', async () => {
    const app = openApp('/entries/new', [...FULL_PERSON, WITH_PETS]);
    const form = await newExpense(app);
    const category = choice(form);
    expect(category.shown()).toEqual(['Pets']);
    expect(await inMore(app.user, form)).toEqual(['Pets']);
    await app.user.type(category.field(), 'Pets');
    await waitFor(() => {
      expect(category.status()).not.toBe('');
    });
    await app.user.click(category.button('Pets'));
    expect(category.chosen()).toEqual(['Pets']);
    expect(await saveOne(app, form)).toMatchObject({
      category_id: 'cat-pets',
      subcategory_id: null,
      amount: 1200,
    });
    expect(screen.queryByText('Choose a category')).toBeNull();
  });
});
