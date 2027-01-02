/** A pick in the category search of the Saved Title editor, and what is stored (#988). */
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import { choice, entryForm, FULL_PERSON, OLD_PERSON, onToday } from './helpers/category-picker';
import {
  EDIT,
  type Editor,
  kept,
  NEW,
  openEditor,
  reopen,
  row,
} from './helpers/saved-title-search';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

/** A new Saved Title with a title typed. */
async function newTitle(seed = FULL_PERSON) {
  const editor = await openEditor(NEW, seed);
  await editor.user.type(editor.title(), 'Corner Cafe');
  return editor;
}

/** Saves, reads the row back, and starts again on the editor. */
async function savedAs(editor: Editor, pattern: string, category: string, sub: string | null) {
  await editor.save();
  expect(await editor.stored()).toEqual([row(pattern, category, sub)]);
  await reopen(editor, pattern);
}

const listRow = async (name: RegExp) =>
  within(await screen.findByRole('main')).findByRole('link', { name });

describe('Saved Title editor: a pick in the category search', () => {
  it('a Subcategory found fills both lists, is saved, listed and shown again (R1, R6)', async () => {
    const editor = await newTitle();
    await editor.user.click(within(editor.dialog()).getByRole('radio', { name: 'Exact' }));
    await editor.search('dentist');
    await editor.tap('Dentist, in Health');
    expect(editor.pair()).toEqual(['Health', 'Dentist']);
    expect(editor.field()).toHaveValue('');
    await waitFor(() => {
      expect(editor.list('Category')).toHaveFocus();
    });
    expect(editor.title()).toHaveValue('Corner Cafe');
    expect(within(editor.dialog()).getByRole('radio', { name: 'Exact' })).toBeChecked();
    await editor.save();
    expect(await editor.stored()).toEqual([row('Corner Cafe', 'cat-health', 'cat-health-dentist')]);
    expect(await listRow(/Corner Cafe/)).toHaveTextContent('Health › Dentist');
    await reopen(editor, 'Corner Cafe');
    expect(editor.pair()).toEqual(['Health', 'Dentist']);
    expect(within(editor.dialog()).getByRole('radio', { name: 'Exact' })).toBeChecked();
  });

  it('a main Category found takes itself and drops the Subcategory chosen before (R6)', async () => {
    const editor = await openEditor(EDIT, [
      ...FULL_PERSON,
      ...kept('cat-health', 'cat-health-dentist'),
    ]);
    expect(editor.pair()).toEqual(['Health', 'Dentist']);
    await editor.search('pets');
    await editor.tap('Pets');
    expect(editor.pair()).toEqual(['Pets', 'None']);
    await savedAs(editor, 'Kept', 'cat-pets', null);
    expect(editor.pair()).toEqual(['Pets', 'None']);
  });

  it('another Subcategory of the chosen Category replaces the one before (R6)', async () => {
    const editor = await openEditor(EDIT, [
      ...FULL_PERSON,
      ...kept('cat-health', 'cat-health-health-insurance'),
    ]);
    expect(editor.pair()).toEqual(['Health', 'Health insurance']);
    await editor.search('dentist');
    await editor.tap('Dentist, in Health');
    expect(editor.pair()).toEqual(['Health', 'Dentist']);
    await savedAs(editor, 'Kept', 'cat-health', 'cat-health-dentist');
    expect(editor.pair()).toEqual(['Health', 'Dentist']);
  });

  it.each([
    {
      side: 'an Income match while an Expense Category is chosen',
      before: 'Health',
      text: 'bonus',
      match: 'Bonus, in Salary',
      pair: ['Salary', 'Bonus'],
      category: 'cat-salary',
      sub: 'cat-salary-bonus',
    },
    {
      side: 'an Expense match while an Income Category is chosen',
      before: 'Salary',
      text: 'dentist',
      match: 'Dentist, in Health',
      pair: ['Health', 'Dentist'],
      category: 'cat-health',
      sub: 'cat-health-dentist',
    },
  ])('$side is found and stored: both Kinds are searched (R9)', async (given) => {
    const editor = await newTitle();
    await editor.choose('Category', given.before);
    await editor.search(given.text);
    expect(editor.status()).toBe('1 category found');
    expect(screen.queryByText(/There are matches under/)).not.toBeInTheDocument();
    await editor.tap(given.match);
    expect(editor.pair()).toEqual(given.pair);
    await savedAs(editor, 'Corner Cafe', given.category, given.sub);
    expect(editor.pair()).toEqual(given.pair);
  });

  it('with the old 12, a main Category found through the search is stored (R6, R11)', async () => {
    const editor = await newTitle(OLD_PERSON);
    await editor.search('dentist');
    await editor.tap('Health');
    expect(editor.pair()).toEqual(['Health', 'None']);
    await savedAs(editor, 'Corner Cafe', 'cat-health', null);
    expect(editor.pair()).toEqual(['Health', 'None']);
  });

  it('a pick in the lists after a pick in the search is the one stored (R6)', async () => {
    const editor = await newTitle();
    await editor.search('dentist');
    await editor.tap('Dentist, in Health');
    await editor.choose('Category', 'Car');
    await editor.choose('Subcategory', 'Car insurance');
    expect(editor.pair()).toEqual(['Car', 'Car insurance']);
    await savedAs(editor, 'Corner Cafe', 'cat-car', 'cat-car-car-insurance');
    expect(editor.pair()).toEqual(['Car', 'Car insurance']);
  });

  it('a new entry with that title gets the pair found in the search (R6)', async () => {
    const editor = await newTitle();
    await editor.search('dentist');
    await editor.tap('Dentist, in Health');
    await editor.save();
    await editor.go('/entries/new');
    const form = await entryForm();
    await editor.user.type(within(form).getByLabelText('Title (optional)'), 'Corner Cafe');
    await waitFor(() => {
      expect(choice(form).chosenSubcategory()).toEqual(['Dentist']);
    });
    expect(choice(form).chosen()).toEqual(['Health']);
  });
});
