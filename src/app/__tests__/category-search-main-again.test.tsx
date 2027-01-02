/** A main Category tapped in the search drops the old Subcategory, also when it is chosen (#967). */
import { categorySeed, entrySeed, testCategory, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId } from '@/domain';
import { FULL_LIST } from '@/domain/categories/ready-made/__tests__/people';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  type App,
  choice,
  entryForm,
  FULL_PERSON,
  OLD_PERSON,
  onToday,
  openApp,
  openMore,
} from './helpers/category-picker';
import { reopened, rowsIn, saveOne } from './helpers/entry-category-save';
import { EDIT, kept, openEditor, reopen, row } from './helpers/saved-title-search';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const CARE = 'cat-personal-care';
const HAIRCUT_ID = 'cat-personal-care-haircut-and-salon';
const HAIRCUT = 'Haircut and salon, in Personal Care';

async function newEntry(seed = FULL_PERSON) {
  const app = openApp('/entries/new', seed);
  const form = await entryForm();
  await app.user.type(within(form).getByLabelText('Amount'), '12');
  return { app, form, category: choice(form) };
}

async function pick(app: App, place: HTMLElement, text: string, match: string) {
  await app.user.type(choice(place).field(), text);
  await app.user.click(choice(place).button(match));
}

async function withHaircut() {
  const entry = await newEntry();
  await pick(entry.app, entry.form, 'haircut', HAIRCUT);
  expect(entry.category.chosen()).toEqual(['Personal Care']);
  expect(entry.category.chosenSubcategory()).toEqual(['Haircut and salon']);
  return entry;
}

/** The form shows the main Category alone, and so do the stored row and the form after a Reload. */
async function expectMainAlone(app: App, form: HTMLElement, id: string, name: string) {
  const category = choice(form);
  expect(category.field()).toHaveValue('');
  expect(category.chosen()).toEqual([name]);
  expect(category.chosenSubcategory()).toEqual(['No subcategory']);

  const saved = await saveOne(app, form);
  expect(saved).toMatchObject({ category_id: id, subcategory_id: null });

  const after = await reopened(app, saved.id);
  expect(after.chosen()).toEqual([name]);
  expect(after.chosenSubcategory()).toEqual(['No subcategory']);
}

describe('the Entry form: a main Category tapped in the search (R6)', () => {
  it('1: drops the Subcategory when that Category is already chosen', async () => {
    const { app, form } = await withHaircut();

    await pick(app, form, 'personal care', 'Personal Care');

    await expectMainAlone(app, form, CARE, 'Personal Care');
  });

  it('2: "Not sure, use Other Expense" drops the own Subcategory (R12)', async () => {
    const stamps = testCategory({
      id: 'own-stamps' as CategoryId,
      name: 'Stamps',
      parentId: 'cat-other-expense' as CategoryId,
    });
    const { app, form, category } = await newEntry([...OLD_PERSON, ...categorySeed([stamps])]);
    await pick(app, form, 'stamps', 'Stamps, in Other Expense');
    expect(category.chosen()).toEqual(['Other Expense']);
    expect(category.chosenSubcategory()).toEqual(['Stamps']);

    await app.user.type(category.field(), 'downtown');
    expect(category.status()).toBe('No categories found');
    await app.user.click(category.button('Not sure, use Other Expense'));

    await expectMainAlone(app, form, 'cat-other-expense', 'Other Expense');
  });

  it('3: drops it also when tapped in the search behind "More" (R15)', async () => {
    const { app, form } = await withHaircut();
    const more = await openMore(app.user, form);
    await app.user.type(
      within(more).getByRole('searchbox', { name: 'Search categories' }),
      'personal care',
    );
    expect(rowsIn(more)).not.toContain('Groceries');

    await app.user.click(within(more).getByRole('button', { name: 'Personal Care' }));

    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Category' })).toBeNull();
    });
    await expectMainAlone(app, form, CARE, 'Personal Care');
  });

  it('4: another Subcategory of the chosen Category replaces the one before', async () => {
    const other = FULL_LIST.find(
      (item) => item.parentId === CARE && item.id !== HAIRCUT_ID && item.name !== 'Not sure',
    );
    if (other === undefined) throw new Error('no second Subcategory of Personal Care');
    const { app, form, category } = await withHaircut();

    await pick(app, form, other.name, `${other.name}, in Personal Care`);

    expect(category.chosenSubcategory()).toEqual([other.name]);
    expect(await saveOne(app, form)).toMatchObject({
      category_id: CARE,
      subcategory_id: other.id,
    });
  });

  it('5: a press on the chosen chip keeps the Subcategory', async () => {
    const { app, form, category } = await withHaircut();

    await app.user.click(category.button('Personal Care'));

    expect(category.chosenSubcategory()).toEqual(['Haircut and salon']);
    expect(await saveOne(app, form)).toMatchObject({
      category_id: CARE,
      subcategory_id: HAIRCUT_ID,
    });
  });
});

describe('the bulk change dialog (R6)', () => {
  /** Alpha is ticked, and Haircut and salon is picked for it in the dialog. */
  async function bulkWithHaircut() {
    const alpha = testEntry({
      id: 'a' as EntryId,
      title: 'Alpha',
      occurredOn: '2026-12-10' as CivilDate,
      categoryId: 'cat-dining-out' as CategoryId,
    });
    const app = openApp('/entries', [...FULL_PERSON, ...entrySeed([alpha])]);
    await app.user.click(await screen.findByRole('checkbox', { name: 'Select Alpha' }));
    await app.user.click(screen.getByRole('button', { name: 'Category' }));
    const dialog = await screen.findByRole('dialog', { name: /^Change category/ });
    await within(dialog).findByRole('searchbox', { name: 'Search categories' });
    await pick(app, dialog, 'haircut', HAIRCUT);
    expect(choice(dialog).field()).toHaveValue('');
    expect(choice(dialog).chosen()).toEqual(['Personal Care']);
    const changedTo = async (sub: string | null) => {
      await app.user.click(within(dialog).getByRole('button', { name: 'Change' }));
      await waitFor(async () => {
        expect(
          await app.query("SELECT category_id, subcategory_id FROM entries WHERE id = 'a'"),
        ).toEqual([{ category_id: CARE, subcategory_id: sub }]);
      });
    };
    return { app, dialog, changedTo };
  }

  it('6: stores the main Category alone after a Subcategory was picked first', async () => {
    const { app, dialog, changedTo } = await bulkWithHaircut();

    await pick(app, dialog, 'personal care', 'Personal Care');

    await changedTo(null);
  });

  it('8: a press on the chosen chip keeps the Subcategory', async () => {
    const { app, dialog, changedTo } = await bulkWithHaircut();

    await app.user.click(choice(dialog).button('Personal Care'));

    await changedTo(HAIRCUT_ID);
  });
});

describe('the Saved Title editor (R6)', () => {
  it('7: stores the main Category alone, also after a reopen', async () => {
    const editor = await openEditor(EDIT, [...FULL_PERSON, ...kept(CARE, HAIRCUT_ID)]);
    expect(editor.pair()).toEqual(['Personal Care', 'Haircut and salon']);

    await editor.search('personal care');
    await editor.tap('Personal Care');

    expect(editor.pair()).toEqual(['Personal Care', 'None']);
    await editor.save();
    expect(await editor.stored()).toEqual([row('Kept', CARE, null)]);
    await reopen(editor, 'Kept');
    expect(editor.pair()).toEqual(['Personal Care', 'None']);
  });
});
