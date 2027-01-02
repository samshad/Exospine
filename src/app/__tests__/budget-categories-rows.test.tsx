/** Closed Subcategories in a Budget's long list: what shows and what is counted (R20, #988). */
import { entrySeed } from '@/db/testing';
import { describe, expect, it, vi } from 'vitest';

import {
  categoryIds,
  editor,
  ENTRIES,
  limitOn,
  listShown,
  openNew,
  openStored,
  pickMode,
  picks,
  rename,
  rowsPerson,
  save,
  spending,
  spentStays,
  stored,
  toggle,
  trip,
  type Mode,
} from './helpers/budget-categories';
import { FULL_PERSON, onToday } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', async () =>
  (await import('@/test/mock-device-clock')).deviceClockMock(),
);
onToday();

const FULL = [...FULL_PERSON, ...ENTRIES];
const PICKED = ['cat-utilities-electricity', 'cat-health-dentist'];
const GROCERIES = [
  'Supermarket',
  'Bakery',
  'Meat and fish',
  'Fruit and vegetables',
  'Convenience store',
  'Beer, wine and spirits',
  'Cleaning and paper goods',
];

describe('Picks in closed groups (R20)', () => {
  // Electricity 8 + Dentist 256 = 264.00 of 511.00.
  it.each<[Mode, string]>([
    ['Only selected', '$264.00 CAD'],
    ['All except', '$247.00 CAD'],
  ])('"%s": stored picks show without a press and stay as they are (R20)', async (mode, spent) => {
    const list = mode === 'Only selected' ? 'includedCategoryIds' : 'excludedCategoryIds';
    const app = await openStored([...FULL, trip({ [list]: categoryIds(...PICKED) })]);
    await listShown();
    expect(editor.ticked().toSorted()).toEqual(['Dentist', 'Electricity']);
    expect(editor.buttons().length).toBeGreaterThan(0);
    await rename(app);
    await save(app);
    expect(await stored(app)).toMatchObject(picks(mode, ...PICKED));
    await spentStays(app, spent);
  });

  // Health 128 + Dentist 256 = 384.00: a main Category brings its Subcategories (story 47).
  it.each(['closed', 'open'])(
    'ticking Health with its Subcategories %s stores and counts the same (R20)',
    async (state) => {
      const app = await openNew(FULL, 'Only selected');
      if (state === 'open') await app.user.click(editor.showUnder('Health'));
      expect(editor.rows().includes('Dentist')).toBe(state === 'open');
      await toggle(app, 'Health');
      await save(app);
      expect(await stored(app)).toMatchObject(picks('Only selected', 'cat-health'));
      await spentStays(app, '$384.00 CAD');
    },
  );
});

describe('When the list of a Budget is long (R20)', () => {
  it('has no field and no button with 30 rows, Business Costs left out (R20, R22)', async () => {
    await openNew(rowsPerson(6), 'Only selected');
    expect(editor.rows()).toHaveLength(30);
    expect(editor.rows()).toContain('Quokka north');
    expect(editor.rows()).not.toContain('Business Costs');
    expect(editor.queryField()).toBeNull();
    expect(editor.buttons()).toEqual([]);
  });

  it('has the field and closed Subcategories with 31 rows (R20)', async () => {
    await openNew(rowsPerson(7), 'Only selected');
    expect(editor.queryField()).not.toBeNull();
    expect(editor.rows()).toHaveLength(9);
    expect(editor.buttons().toSorted()).toEqual(['Show 15 subcategories', 'Show 7 subcategories']);
  });
});

describe('The button "Show ... subcategories" of a Budget (R20)', () => {
  it('leaves out and shows at once those with spending in this period or a limit (R20)', async () => {
    const app = await openStored([
      ...FULL_PERSON,
      ...entrySeed([
        spending(100, 'cat-groceries', 'cat-groceries-bakery'),
        spending(200, 'cat-groceries', 'cat-groceries-fruit-and-vegetables', '2026-12-01'),
      ]),
      trip(),
      limitOn('cat-groceries-meat-and-fish'),
    ]);
    await pickMode(app, 'Only selected');
    await listShown();
    expect(editor.rows().filter((name) => GROCERIES.includes(name))).toEqual([
      'Bakery',
      'Meat and fish',
    ]);
    const button = editor.showUnder('Groceries');
    expect(button).toHaveTextContent(/^Show 5 subcategories$/);
    await app.user.click(button);
    expect(editor.rows().filter((name) => GROCERIES.includes(name))).toEqual(GROCERIES);
    expect(editor.box('Supermarket')).toHaveFocus();
    expect(editor.ticked()).toEqual([]);
  });

  it('brings a row whose tick is stored and counted, and no other (R20)', async () => {
    const app = await openNew(FULL, 'Only selected');
    expect(editor.rows()).not.toContain('Dentist');
    await app.user.click(editor.showUnder('Health'));
    await toggle(app, 'Dentist');
    await save(app);
    expect(await stored(app)).toMatchObject(picks('Only selected', 'cat-health-dentist'));
    await spentStays(app, '$256.00 CAD');
  });

  it('says "Show 1 subcategory" for one and puts the focus on it (R20)', async () => {
    const app = await openNew(rowsPerson(7, ['Lonely bus']), 'Only selected');
    const button = editor.showUnder('Transport');
    expect(button).toHaveTextContent(/^Show 1 subcategory$/);
    expect(editor.rows()).not.toContain('Lonely bus');
    await app.user.click(button);
    expect(editor.box('Lonely bus')).toHaveFocus();
    expect(editor.ticked()).toEqual([]);
  });
});
