/** The Subcategory chips of the Entry form (#987). */
import type { Statement } from '@/db';
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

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

/** The first 8 of the 15 Subcategories of Health. */
const HEALTH_FIRST = [
  'Doctor',
  'Prescriptions',
  'Non-prescription medicine',
  'Medical tests',
  'Dentist',
  'Eye care and glasses',
  'Hearing aids',
  'Physio and massage',
];
const HEALTH_REST = [
  'Counselling',
  'Hospital and ambulance',
  'Medical equipment',
  'Home care',
  'Vitamins and supplements',
  'Health insurance',
  'Travel for treatment',
];
const NONE = 'No subcategory';
const SHOW_15 = 'Show all 15 subcategories';
const CLOSED = [NONE, ...HEALTH_FIRST, SHOW_15];

async function newEntry(seed: readonly Statement[] = FULL_PERSON) {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  await app.user.type(within(form).getByLabelText('Amount'), '12');
  return { app, form, category: choice(form) };
}

const storedHealth = (): Statement[] => [
  ...FULL_PERSON,
  ...entrySeed([
    testEntry({
      id: 'stored' as EntryId,
      categoryId: 'cat-health' as CategoryId,
      subcategoryId: 'cat-health-dentist' as CategoryId,
    }),
  ]),
];

const press = (app: App, button: HTMLElement) => app.user.click(button);

describe('the Subcategories under a Category', () => {
  it('all show, without a button, when there are 9 (R16)', async () => {
    const { app, form, category } = await newEntry();
    await press(app, within(form).getByRole('tab', { name: 'Income' }));

    await press(app, category.button('Salary'));

    expect(category.subcategories()).toEqual([
      NONE,
      'Regular pay',
      'Overtime',
      'Bonus',
      'Commission',
      'Tips',
      'Second job',
      'Vacation pay',
      'Severance',
      'Sick or disability pay',
    ]);
  });

  it('show 8 and a button when there are 10 (R16)', async () => {
    const archived = HEALTH_REST.slice(2).map((name) => ({
      sql: "UPDATE categories SET is_archived = 1 WHERE parent_id = 'cat-health' AND name = ?",
      params: [name],
    }));
    const { app, category } = await newEntry([...FULL_PERSON, ...archived]);

    await press(app, category.button('Health'));

    expect(category.subcategories()).toEqual([NONE, ...HEALTH_FIRST, 'Show all 10 subcategories']);
  });

  it('open in full at the button, with the focus on the first new chip (R16)', async () => {
    const { app, category } = await newEntry();
    await press(app, category.button('Health'));
    expect(category.subcategories()).toEqual(CLOSED);

    await press(app, category.subcategory(SHOW_15));

    expect(category.subcategories()).toEqual([NONE, ...HEALTH_FIRST, ...HEALTH_REST]);
    await waitFor(() => {
      expect(category.subcategory('Counselling')).toHaveFocus();
    });
  });

  it('show the chosen one beside the first 8, and focus past it on opening (R16)', async () => {
    const { app, category } = await newEntry();
    await app.user.type(category.field(), 'counselling');

    await press(app, category.button('Counselling, in Health'));

    expect(category.subcategories()).toEqual([NONE, ...HEALTH_FIRST, 'Counselling', SHOW_15]);
    expect(category.chosenSubcategory()).toEqual(['Counselling']);

    await press(app, category.subcategory(SHOW_15));

    await waitFor(() => {
      expect(category.subcategory('Hospital and ambulance')).toHaveFocus();
    });
  });

  it('start closed again under another Category (R16)', async () => {
    const { app, category } = await newEntry();
    await press(app, category.button('Health'));
    await press(app, category.subcategory(SHOW_15));

    await press(app, category.button('Car'));
    expect(category.subcategories()).toContain('Show all 13 subcategories');
    await press(app, category.button('Health'));

    expect(category.subcategories()).toEqual(CLOSED);
  });

  it('keep the chosen one when its Category is pressed again (R16)', async () => {
    const { app, form, category } = await newEntry();
    await press(app, category.button('Health'));
    await press(app, category.subcategory('Dentist'));

    await press(app, category.button('Health'));

    expect(category.chosenSubcategory()).toEqual(['Dentist']);
    expect(await saveOne(app, form)).toMatchObject({ subcategory_id: 'cat-health-dentist' });
  });

  it('store one from behind the button and show it after a Reload (R16)', async () => {
    const { app, form, category } = await newEntry();
    await press(app, category.button('Health'));
    await press(app, category.subcategory(SHOW_15));
    await press(app, category.subcategory('Home care'));

    const row = await saveOne(app, form);

    expect(row).toMatchObject({
      category_id: 'cat-health',
      subcategory_id: 'cat-health-home-care',
    });
    const after = await reopened(app, row.id);
    expect(after.chosen()).toEqual(['Health']);
    expect(after.chosenSubcategory()).toEqual(['Home care']);
    expect(after.subcategories()).toEqual([NONE, ...HEALTH_FIRST, 'Home care', SHOW_15]);
  });
});

describe('the Subcategory of a stored Entry', () => {
  async function openStored() {
    const app = openApp('/entries/stored', storedHealth());
    const form = await entryForm('Edit entry');
    return { app, form, category: choice(form) };
  }

  it('is not edited by opening the full list (R16)', async () => {
    const { app, form, category } = await openStored();
    await press(app, category.subcategory(SHOW_15));
    expect(category.subcategories()).toContain('Travel for treatment');

    await press(app, within(form).getByRole('button', { name: 'Cancel' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit entry' })).not.toBeInTheDocument();
    });
    expect(screen.queryByRole('dialog', { name: 'Discard changes?' })).not.toBeInTheDocument();
  });

  it('asks before it drops another chosen one (R16)', async () => {
    const { app, form, category } = await openStored();
    await press(app, category.subcategory('Doctor'));

    await press(app, within(form).getByRole('button', { name: 'Cancel' }));

    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeInTheDocument();
  });

  it.each([
    ['another one', 'Doctor', 'cat-health-doctor'],
    [NONE, NONE, null],
  ])('can be changed to %s and stays so after a Reload (R16)', async (_, name, stored) => {
    const { app, form, category } = await openStored();
    expect(category.chosenSubcategory()).toEqual(['Dentist']);
    await press(app, category.subcategory(name));

    const row = await saveOne(app, form);

    expect(row).toMatchObject({ category_id: 'cat-health', subcategory_id: stored });
    const after = await reopened(app, row.id);
    expect(after.chosen()).toEqual(['Health']);
    expect(after.chosenSubcategory()).toEqual([name]);
  });
});
