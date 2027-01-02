/** Bulk change of the Category: what is picked in the dialog is what is stored (#987). */
import { entrySeed, testEntry } from '@/db/testing';
import type { CategoryId, CivilDate, EntryId } from '@/domain';
import { screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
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

/** An Expense of 10 December 2026 that has `category` and `sub`. */
const entry = (id: string, title: string, category: string, sub: string | null = null) =>
  testEntry({
    id: id as EntryId,
    title,
    occurredOn: '2026-12-10' as CivilDate,
    categoryId: category as CategoryId,
    subcategoryId: sub as CategoryId | null,
  });

/** Alpha and Bravo get ticked, Charlie never. */
const THREE = [
  ...FULL_PERSON,
  ...entrySeed([
    entry('a', 'Alpha', 'cat-groceries', 'cat-groceries-bakery'),
    entry('b', 'Bravo', 'cat-dining-out'),
    entry('c', 'Charlie', 'cat-groceries', 'cat-groceries-bakery'),
  ]),
];

const row = (id: string, category: string, sub: string | null) => ({ id, category, sub });
const ALPHA = row('a', 'cat-groceries', 'cat-groceries-bakery');
const BRAVO = row('b', 'cat-dining-out', null);
const CHARLIE = row('c', 'cat-groceries', 'cat-groceries-bakery');
const BEFORE = [ALPHA, BRAVO, CHARLIE];

/** The first 8 of a person whose use lifts nothing else, in the order of the list. */
const FIRST_EIGHT = [
  'Groceries',
  'Dining Out',
  'Bills and Utilities',
  'Housing',
  'Health',
  'Car',
  'Shopping',
  'Other Expense',
];

function open(seed = THREE, from?: string) {
  const app = openApp('/entries', seed, from);
  const { user } = app;
  const stored = () =>
    app.query(`SELECT id, category_id AS category, subcategory_id AS sub FROM entries
      WHERE id IN ('a', 'b', 'c') ORDER BY id`);
  /** Ticks these rows, presses "Category" and waits for the dialog and its choices. */
  const change = async (...titles: string[]) => {
    for (const title of titles) {
      await user.click(await screen.findByRole('checkbox', { name: `Select ${title}` }));
    }
    await user.click(screen.getByRole('button', { name: 'Category' }));
    const dialog = await screen.findByRole('dialog', { name: /^Change category/ });
    await within(dialog).findByRole('searchbox', { name: 'Search categories' });
    return dialog;
  };
  const press = async (place: HTMLElement, name: string) => {
    await user.click(within(place).getByRole('button', { name }));
  };
  /** Types into the search of the dialog and taps one match. */
  const pick = async (dialog: HTMLElement, text: string, match: string) => {
    await user.type(choice(dialog).field(), text);
    await user.click(choice(dialog).button(match));
  };
  const saved = (rows: ReturnType<typeof row>[]) =>
    waitFor(async () => {
      expect(await stored()).toEqual(rows);
    });
  return { ...app, stored, change, press, pick, saved };
}

const HAIRCUT = 'Haircut and salon, in Personal Care';
const haircut = (id: string) => row(id, 'cat-personal-care', 'cat-personal-care-haircut-and-salon');

describe('a Subcategory found in the search of the bulk dialog', () => {
  it('sets Category and Subcategory of every ticked Entry, also after a Reload (R6)', async () => {
    const app = open();
    const dialog = await app.change('Alpha', 'Bravo');
    await app.pick(dialog, 'haircut', HAIRCUT);
    expect(choice(dialog).field()).toHaveValue('');
    expect(choice(dialog).chosen()).toEqual(['Personal Care']);
    expect(choice(dialog).button('Personal Care')).toHaveFocus();
    await app.press(dialog, 'Change');
    const after = [haircut('a'), haircut('b'), CHARLIE];
    await app.saved(after);

    app.reload('/entries/a');
    const form = await entryForm('Edit entry');
    expect(choice(form).chosen()).toEqual(['Personal Care']);
    expect(choice(form).chosenSubcategory()).toEqual(['Haircut and salon']);
    expect(await app.stored()).toEqual(after);
  });

  it('is undone: each Entry gets its old Category and Subcategory back (R6)', async () => {
    const app = open();
    const dialog = await app.change('Alpha', 'Bravo');
    await app.pick(dialog, 'haircut', HAIRCUT);
    await app.press(dialog, 'Change');
    await app.saved([haircut('a'), haircut('b'), CHARLIE]);
    await app.user.click(await screen.findByRole('button', { name: 'Undo' }));
    await app.saved(BEFORE);
  });

  it('is stored for an Expense made Income, after "Make refunds?" (R6)', async () => {
    const app = open();
    const dialog = await app.change('Alpha');
    await app.user.click(within(dialog).getByRole('radio', { name: 'Income' }));
    await app.pick(dialog, 'bonus', 'Bonus, in Salary');
    await app.press(dialog, 'Change');
    expect(await screen.findByText('Make refunds?')).toBeVisible();
    expect(screen.getByText(/^1 entry will become a refund of/)).toBeVisible();
    expect(await app.stored()).toEqual(BEFORE);
    await app.user.click(screen.getByRole('button', { name: 'Change' }));
    await app.saved([row('a', 'cat-salary', 'cat-salary-bonus'), BRAVO, CHARLIE]);
  });
});

describe('the choices of the bulk dialog', () => {
  it('shows the most used Categories first, filled up, in the order of the list (R13)', async () => {
    const app = open([...THREE, ...used('cat-pets', 4), ...used('cat-travel', 3)]);
    const dialog = await app.change('Alpha');
    // Use: Pets 4, Travel 3, Groceries 2, Dining Out 1; four more come from the top of the list.
    expect(choice(dialog).shown()).toEqual([
      'Groceries',
      'Dining Out',
      'Bills and Utilities',
      'Housing',
      'Health',
      'Car',
      'Travel',
      'Pets',
    ]);
  });

  it('counts again at each opening in the same page (R13)', async () => {
    const app = open();
    const first = await app.change('Alpha', 'Bravo');
    expect(choice(first).shown()).toEqual(FIRST_EIGHT);
    await app.pick(first, 'vet', 'Vet, in Pets');
    await app.press(first, 'Change');
    const vet = (id: string) => row(id, 'cat-pets', 'cat-pets-vet');
    await app.saved([vet('a'), vet('b'), CHARLIE]);

    const second = await app.change('Charlie');
    expect(choice(second).shown()).toEqual([...FIRST_EIGHT.slice(0, 7), 'Pets']);
  });

  it('drops the old Subcategory when another Category is tapped, also after a Reload (R6)', async () => {
    const app = open();
    const dialog = await app.change('Alpha');
    await app.press(dialog, 'Health');
    await app.press(dialog, 'Change');
    const after = [row('a', 'cat-health', null), BRAVO, CHARLIE];
    await app.saved(after);

    app.reload('/entries/a');
    const form = await entryForm('Edit entry');
    expect(choice(form).chosen()).toEqual(['Health']);
    expect(choice(form).chosenSubcategory()).toEqual(['No subcategory']);
    expect(await app.stored()).toEqual(after);
  });

  it('stores "Not sure" picked in "More" (R12)', async () => {
    const app = open();
    const dialog = await app.change('Alpha');
    const more = await openMore(app.user, dialog);
    await app.user.click(within(more).getByRole('button', { name: /^Not sure/ }));
    await app.press(dialog, 'Change');
    await app.saved([row('a', 'cat-other-expense', 'cat-other-expense-not-sure'), BRAVO, CHARLIE]);
  });
});

describe('a bulk dialog that is left without "Change"', () => {
  it('stores nothing when Back follows a picked match (R6)', async () => {
    const app = open(THREE, '/');
    const dialog = await app.change('Alpha', 'Bravo');
    await app.pick(dialog, 'haircut', HAIRCUT);
    expect(within(dialog).getByRole('button', { name: 'Change' })).toBeEnabled();
    await app.back();
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    expect(await app.stored()).toEqual(BEFORE);
    app.reload('/entries');
    await screen.findByRole('checkbox', { name: 'Select Alpha' });
    expect(await app.stored()).toEqual(BEFORE);
  });

  it('stores nothing when Cancel follows a picked match (R6)', async () => {
    const app = open();
    const dialog = await app.change('Alpha', 'Bravo');
    await app.pick(dialog, 'haircut', HAIRCUT);
    expect(within(dialog).getByRole('button', { name: 'Change' })).toBeEnabled();
    await app.press(dialog, 'Cancel');
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(await app.stored()).toEqual(BEFORE);
    app.reload('/entries');
    await screen.findByRole('checkbox', { name: 'Select Alpha' });
    expect(await app.stored()).toEqual(BEFORE);
  });

  it('takes typed text alone as no pick (R1)', async () => {
    const app = open();
    const dialog = await app.change('Alpha');
    await app.user.type(choice(dialog).field(), 'haircut{Enter}');
    expect(choice(dialog).shown()).toContain(HAIRCUT);
    expect(within(dialog).getByRole('button', { name: 'Change' })).toBeDisabled();
    await app.press(dialog, 'Cancel');
    expect(await app.stored()).toEqual(BEFORE);
  });
});
