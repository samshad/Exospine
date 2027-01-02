/** Picking in the searched list of a Budget's Categories (R20, #988). */
import { entrySeed } from '@/db/testing';
import { screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';

import {
  categoryIds,
  editor,
  editStored,
  ENTRIES,
  listShown,
  openNew,
  openStored,
  picks,
  rowsPerson,
  save,
  spending,
  spentStays,
  stored,
  toggle,
  trip,
  type,
} from './helpers/budget-categories';
import { FULL_PERSON, onToday } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const FULL = [...FULL_PERSON, ...ENTRIES];
const ELECTRICITY = 'cat-utilities-electricity';
const BAKERY = 'cat-groceries-bakery';
const UNSAVED = 'You have unsaved changes in this budget.';

describe('Budget Categories chosen through the search (R20)', () => {
  // Pets 1 + Pet food 2 + Electricity 8 = 11.00; all Entries are 511.00.
  it.each([
    ['Only selected', '$11.00 CAD'],
    ['All except', '$500.00 CAD'],
  ] as const)(
    '"%s": a found main Category and a found Subcategory are stored and counted (R20)',
    async (mode, spent) => {
      const app = await openNew(FULL, mode);
      await type(app, 'pets');
      await toggle(app, 'Pets');
      await type(app, 'hydro');
      await toggle(app, 'Electricity');
      await save(app);
      expect(await stored(app)).toMatchObject(picks(mode, 'cat-pets', ELECTRICITY));
      await spentStays(app, spent);
      await app.go(`/plan/budgets/${(await stored(app)).id}/edit`);
      await screen.findByRole('dialog', { name: 'Edit budget' });
      await listShown();
      expect(editor.ticked().toSorted()).toEqual(['Electricity', 'Pets']);
      expect(editor.field()).toHaveValue('');
    },
  );

  it('a pick hidden by the next search is saved with it, the text still there (R20)', async () => {
    const app = await openNew(FULL, 'Only selected');
    await type(app, 'hydro');
    await toggle(app, 'Electricity');
    await type(app, 'bakery');
    await toggle(app, 'Bakery');
    expect(editor.field()).toHaveValue('bakery');
    await save(app);
    expect(await stored(app)).toMatchObject(picks('Only selected', ELECTRICITY, BAKERY));
    await spentStays(app, '$40.00 CAD');
  });

  it('a row unticked during a search stays in its place and is not saved (R20)', async () => {
    // No Entry of Bakery in this period: a row with spending would show in any case.
    const app = await openStored([
      ...FULL_PERSON,
      ...entrySeed([
        spending(800, 'cat-utilities', ELECTRICITY),
        spending(1600, 'cat-utilities', 'cat-utilities-internet'),
      ]),
      trip({ includedCategoryIds: categoryIds(ELECTRICITY, BAKERY) }),
    ]);
    await listShown();
    await type(app, 'hydro');
    const before = editor.rows();
    expect(editor.ticked()).toEqual(['Bakery', 'Electricity']);
    await toggle(app, 'Bakery');
    expect(editor.rows()).toEqual(before);
    expect(editor.box('Bakery')).not.toBeChecked();
    await type(app, '');
    expect(editor.rows()).toContain('Bakery');
    expect(editor.rows()).not.toContain('Supermarket'); // the group is still closed
    await save(app);
    expect(await stored(app)).toMatchObject(picks('Only selected', ELECTRICITY));
    await spentStays(app, '$8.00 CAD');
  });
});

describe('The field "Search categories" of a Budget (R20)', () => {
  it('says how many rows were found: one, several, none (R20, R8)', async () => {
    const app = await openNew(rowsPerson(7), 'Only selected');
    await type(app, 'wombat');
    await waitFor(() => {
      expect(editor.status()).toBe('1 category found');
    });
    await type(app, 'quokka');
    expect(editor.status()).toBe('2 categories found');
    expect(editor.rows()).toEqual(['Health', 'Quokka north', 'Quokka south']);
    await type(app, 'zzzzzz');
    expect(editor.status()).toBe('No categories found');
    expect(editor.rows()).toEqual([]);
  });

  it('Enter saves and ticks nothing; Escape empties the field and stays (R20, R10)', async () => {
    const app = await openNew(rowsPerson(7), 'Only selected');
    await type(app, 'wombat');
    await app.user.keyboard('{Enter}');
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(await app.query('SELECT id FROM budgets')).toEqual([]);
    expect(editor.ticked()).toEqual([]);
    expect(screen.getByRole('button', { name: 'Save' })).toBeEnabled();
    await app.user.keyboard('{Escape}');
    expect(editor.field()).toHaveValue('');
    expect(screen.getByRole('dialog', { name: 'New budget' })).toBeVisible();
  });

  it('typed text is no edit: Cancel asks nothing, but asks after a tick (R20)', async () => {
    const seed = [...rowsPerson(7), trip({ includedCategoryIds: categoryIds('cat-groceries') })];
    const app = await openStored(seed);
    await listShown();
    await type(app, 'wombat');
    await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Edit budget' })).toBeNull();
    });
    expect(screen.queryByText(UNSAVED)).toBeNull();
    await editStored(app);
    await listShown();
    await type(app, 'wombat');
    await toggle(app, 'Wombat');
    await app.user.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(await screen.findByText(UNSAVED)).toBeVisible();
  });
});
