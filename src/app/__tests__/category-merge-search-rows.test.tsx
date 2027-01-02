/** Which rows the search of the Merge dialog offers, finds and counts (#988). */
import { categorySeed, testCategory } from '@/db/testing';
import type { CategoryId } from '@/domain';
import { describe, expect, it, vi } from 'vitest';

import { archived, openMergeEditor } from './helpers/category-merge-search';
import { onToday } from './helpers/category-picker';

vi.mock('@/shared/lib/device-clock', () => ({
  deviceNow: () => Date.now(),
  deviceTimeZone: () => 'UTC',
}));

onToday();

/**
 * Subcategories the person made, as id without "own-", name and main Category. Their names are in no
 * ready-made name or search word: an archived ready-made one counts as lacked, and then its words
 * lead to its main Category (R11).
 */
const own = (...rows: readonly (readonly [string, string, string])[]) =>
  categorySeed(
    rows.map(([key, name, main], place) =>
      testCategory({
        id: `own-${key}` as CategoryId,
        name,
        parentId: `cat-${main}` as CategoryId,
        sortOrder: 50 + place,
      }),
    ),
  );

const archivedOwn = (key: string) => [
  { sql: 'UPDATE categories SET is_archived = 1 WHERE id = ?', params: [`own-${key}`] },
];

/** Opens the Merge dialog of one Category. */
async function openPicker(categoryId: string, extra: Parameters<typeof openMergeEditor>[1] = []) {
  const merge = await openMergeEditor(categoryId, extra);
  await merge.startMerge();
  return merge;
}
type Merge = Awaited<ReturnType<typeof openPicker>>;

/** What a person reads after typing `text`: the rows and the status. */
async function found(merge: Merge, text: string) {
  await merge.search(text);
  return [merge.rows(), merge.status()];
}

const NONE = [[], 'No categories found'];
const one = (name: string) => [[name], '1 category found'];

/** Eight of the 21 other main Categories of Expense, so that 13 are left to merge Pets into. */
const EIGHT = [
  'car',
  'house-and-garden',
  'clothing',
  'travel',
  'hobbies-and-sports',
  'children',
  'education',
  'gifts-and-giving',
];

describe('the rows of "Search categories" in the Merge dialog', () => {
  it.each([
    { targets: 12, gone: [...EIGHT, 'insurance'], fields: 0 },
    { targets: 13, gone: EIGHT, fields: 1 },
  ])('with $targets Categories to merge into there are $fields search fields (R19)', async (c) => {
    const merge = await openPicker('cat-pets', archived(...c.gone));
    expect(merge.rows()).toHaveLength(c.targets);
    expect(merge.queryField() === null ? 0 : 1).toBe(c.fields);
  });

  it('an Income Category with 7 others to merge into has no field (R19)', async () => {
    const merge = await openPicker('cat-salary');
    expect(merge.rows()).toHaveLength(7);
    expect(merge.queryField()).toBeNull();
  });

  it('counts several and none, and has no "Not sure" row (R8, R19)', async () => {
    const merge = await openPicker('cat-pets');
    expect(await found(merge, 'office')).toEqual([
      ['Shopping', 'Business Costs'],
      '2 categories found',
    ]);
    expect(await found(merge, 'qqqq')).toEqual(NONE);
  });

  it('never finds the merged main Category or what stands under it (R19)', async () => {
    const merge = await openPicker('cat-pets');
    expect(await found(merge, 'vet')).toEqual(NONE);
    expect(await found(merge, 'kennel')).toEqual(NONE);
    await merge.search('pets');
    expect(merge.rows()).not.toContain('Pets');
    expect(await found(merge, 'haircut')).toEqual(one('Personal Care'));
  });

  it('never finds the merged Subcategory, but finds those beside it (R19)', async () => {
    const merge = await openPicker(
      'own-wumpus',
      own(['wumpus', 'Wumpus', 'pets'], ['club', 'Wumpus club', 'pets']),
    );
    expect(await found(merge, 'wumpus')).toEqual(one('Pets → Wumpus club'));
  });

  it('merging a Subcategory, "animal" shows every other row under Pets (R19)', async () => {
    const merge = await openPicker('cat-pets-vet');
    expect(await found(merge, 'animal')).toEqual([
      [
        'Pet food',
        'Pet medicine',
        'Pet insurance',
        'Grooming',
        'Boarding and sitting',
        'Pet supplies',
      ].map((sub) => `Pets → ${sub}`),
      '6 categories found',
    ]);
  });

  it('never finds an archived main Category (R19)', async () => {
    const merge = await openPicker('cat-pets', archived('personal-care'));
    expect(await found(merge, 'personal care')).not.toContainEqual(['Personal Care']);
    expect(merge.rows()).not.toContain('Personal Care');
    expect(await found(merge, 'dentist')).toEqual(one('Health'));
  });

  it('never finds an archived Subcategory (R19)', async () => {
    const merge = await openPicker('cat-pets-vet', [
      ...own(['quibble', 'Quibble', 'personal-care'], ['club', 'Quibble club', 'personal-care']),
      ...archivedOwn('quibble'),
    ]);
    expect(await found(merge, 'quibble')).toEqual(one('Personal Care → Quibble club'));
  });

  it('a main Category is not found by the words of its archived Subcategory (R19)', async () => {
    const merge = await openPicker('cat-pets', [
      ...own(['quibble', 'Quibble', 'personal-care'], ['club', 'Quibble club', 'health']),
      ...archivedOwn('quibble'),
    ]);
    expect(await found(merge, 'quibble')).toEqual(one('Health'));
  });
});
