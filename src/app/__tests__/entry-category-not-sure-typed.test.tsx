/** "Not sure" typed in the Entry form: one row, the last, and no match (#989). */
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  choice,
  entryForm,
  FULL_PERSON,
  OLD_PERSON,
  onToday,
  openApp,
} from './helpers/category-picker';
import { saveOne } from './helpers/entry-category-save';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const OWN = categorySeed([testCategory({ id: 'own-not-sure' as CategoryId, name: 'Not sure' })]);

async function typed(
  seed: Parameters<typeof openApp>[1],
  text: string,
  kind: 'Expense' | 'Income' = 'Expense',
) {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  await app.user.type(within(form).getByLabelText('Amount'), '12');
  await app.user.click(within(form).getByRole('tab', { name: kind }));
  const category = choice(form);
  await app.user.type(category.field(), text);
  return { app, form, category };
}

describe('"Not sure" typed by a person with the old 12', () => {
  it.each([
    ['Expense', 'not sure', 'Other Expense'],
    ['Expense', 'not su', 'Other Expense'],
    ['Income', 'not sure', 'Other Income'],
    ['Income', 'not su', 'Other Income'],
  ] as const)('under %s, "%s" is no match and shows its row once (R8, R12)', async (...row) => {
    const [kind, text, name] = row;
    const { category } = await typed(OLD_PERSON, text, kind);

    expect(category.status()).toBe('No categories found');
    expect(category.shown()).toEqual([`Not sure, use ${name}`]);
  });

  it('still finds "Other Expense" by its own name (R2)', async () => {
    const { category } = await typed(OLD_PERSON, 'other');

    expect(category.status()).toBe('1 category found');
    expect(category.shown()).toEqual(['Other Expense', 'Not sure, use Other Expense']);
  });

  it('finds and saves a Category the person named "Not sure" (R2)', async () => {
    const { app, form, category } = await typed([...OLD_PERSON, ...OWN], 'not sure');
    expect(category.status()).toBe('1 category found');
    expect(category.shown()).toEqual(['Not sure', 'Not sure, use Other Expense']);

    await app.user.click(category.button('Not sure'));

    expect(await saveOne(app, form)).toMatchObject({
      category_id: 'own-not-sure',
      subcategory_id: null,
    });
  });
});

it('"Not sure" typed with the full list shows its row once, not counted (R8, R12)', async () => {
  const { category } = await typed(FULL_PERSON, 'not sure');

  expect(category.status()).toBe('No categories found');
  expect(category.shown()).toEqual(['Not sure']);
});
