/** What is saved when a pick meets a title, or replaces a Subcategory, in the Entry form (#987). */
import { entrySeed, savedTitleSeed, testEntry, testSavedTitle } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { pickInMore } from './helpers/business-costs';
import {
  type App,
  choice,
  entryForm,
  FULL_PERSON,
  onToday,
  openApp,
} from './helpers/category-picker';
import { reopened, saveOne } from './helpers/entry-category-save';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

type Choice = ReturnType<typeof choice>;

/** The Saved Title "Corner Store" stands for Groceries. */
const TITLED = [...FULL_PERSON, ...savedTitleSeed([testSavedTitle()])];

async function newEntry() {
  const app = openApp('/entries/new', TITLED);
  const form = await entryForm();
  await app.user.type(within(form).getByLabelText('Amount'), '12');
  return { app, form, category: choice(form) };
}

const typeTitle = (app: App, form: HTMLElement) =>
  app.user.type(within(form).getByLabelText('Title (optional)'), 'Corner Store');

describe('a title typed after a pick', () => {
  it('chooses Groceries when nothing was picked', async () => {
    const { app, form, category } = await newEntry();
    expect(category.chosen()).toEqual([]);

    await typeTitle(app, form);

    expect(category.chosen()).toEqual(['Groceries']);
  });

  it.each([
    [
      'a Subcategory from the search',
      async (app: App, _: HTMLElement, category: Choice) => {
        await app.user.type(category.field(), 'dentist');
        await app.user.click(category.button('Dentist, in Health'));
      },
      'cat-health',
      'cat-health-dentist',
      'Health',
    ],
    [
      'a Category from "More"',
      (app: App, form: HTMLElement) => pickInMore(app.user, form, 'Pets'),
      'cat-pets',
      null,
      'Pets',
    ],
  ] as const)('leaves %s alone, and that is saved (R6)', async (_, pick, main, sub, name) => {
    const { app, form, category } = await newEntry();
    await pick(app, form, category);

    await typeTitle(app, form);

    expect(category.chosen()).toEqual([name]);
    expect(await saveOne(app, form)).toMatchObject({
      category_id: main,
      subcategory_id: sub,
      title: 'Corner Store',
    });
  });
});

describe('a stored Dentist Entry moved to another Category', () => {
  const DENTIST_ENTRY = testEntry({
    categoryId: 'cat-health' as CategoryId,
    subcategoryId: 'cat-health-dentist' as CategoryId,
    title: 'Checkup',
  });

  it.each([
    [
      'a main Category tapped in the search',
      async (app: App, category: Choice) => {
        await app.user.type(category.field(), 'insurance');
        await app.user.click(category.button('Insurance'));
      },
      'cat-insurance',
      'Insurance',
    ],
    [
      'another chip',
      (app: App, category: Choice) => app.user.click(category.button('Car')),
      'cat-car',
      'Car',
    ],
  ] as const)(
    'by %s is saved without a Subcategory, also after a Reload (R5, R6)',
    async (_, move, main, name) => {
      const app = openApp('/entries/entry-1', [...FULL_PERSON, ...entrySeed([DENTIST_ENTRY])]);
      const form = await entryForm('Edit entry');
      const category = choice(form);
      expect(category.chosenSubcategory()).toEqual(['Dentist']);

      await move(app, category);

      expect(category.chosen()).toEqual([name]);
      const row = await saveOne(app, form);
      expect(row).toMatchObject({ category_id: main, subcategory_id: null });

      const after = await reopened(app, row.id);
      expect(after.chosen()).toEqual([name]);
      expect(after.chosenSubcategory()).toEqual(['No subcategory']);
    },
  );
});
