/** R36, plan §6: an untouched new Device takes Drive's Categories as they are, without doubles. */
import { afterEach, describe, expect, it } from 'vitest';

import type { CategoryId } from '@/domain';
import { categoryFaults } from '@/domain/sync/__tests__/helpers/ready-made-rows';

import {
  addSuggested,
  categoryIds,
  categoryNamed,
  deleteCategories,
  expectSoundJoin,
  fullList,
  joinWith,
  moneyOf,
  putBack,
} from './helpers/sync-categories';
import { entryStatement, holdings } from './helpers/sync-data';
import { createWorld } from './helpers/sync-devices';

const world = createWorld();
afterEach(() => {
  world.end();
});

const lunch = entryStatement('lunch', 1000, { categoryId: 'cat-dining-out' as CategoryId });

describe('R36 an untouched new Device', () => {
  it.each([
    { drive: 'the old 12', options: { seed: [lunch] }, count: 12 },
    { drive: 'the full list', options: fullList([lunch]), count: 272 },
  ])('with the full list joins a Drive with $drive', async ({ options, count }) => {
    const a = await world.device(options);
    const before = (await holdings(a)).categories;
    expect(before).toHaveLength(count);
    const money = await moneyOf(a);

    const b = await joinWith(world, fullList([], 9000));

    await expectSoundJoin(world, [a, b], [money]);
    expect((await holdings(a)).categories).toEqual(before);
  });
});

describe('the helpers of this set-up', () => {
  it('delete a Category with its Subcategories, and put it back', async () => {
    const a = await world.device(fullList());
    await deleteCategories(a, ['cat-pets'], 5000);
    expect(await categoryIds(a)).toHaveLength(264);
    await putBack(a, ['cat-pets'], 6000);
    expect(await categoryIds(a)).toHaveLength(272);
    expect(await categoryNamed(a, 'cat-pets-vet')).toMatchObject({ parent_id: 'cat-pets' });
  });

  it('add from Suggested categories', async () => {
    const a = await world.device();
    const added = await addSuggested(
      a,
      { categories: ['cat-pets'], subcategories: ['cat-pets-vet'] },
      5000,
    );
    expect(added).toEqual({ categoryIds: ['cat-pets'], subcategoryIds: ['cat-pets-vet'] });
    expect(await categoryIds(a)).toHaveLength(14);
  });

  it('name each broken link', () => {
    const categories = [
      { id: 'food', parent_id: null },
      { id: 'snacks', parent_id: 'food' },
      { id: 'pets', parent_id: null },
      { id: 'vet', parent_id: 'lost' },
      { id: 'crisps', parent_id: 'snacks' },
    ];
    const entry = <Main extends string | null>(
      id: string,
      category_id: Main,
      subcategory_id: string | null = null,
    ) => ({
      id,
      category_id,
      subcategory_id,
    });
    expect(
      categoryFaults({
        categories,
        entries: [
          entry('sound', 'food', 'snacks'),
          entry('none', null),
          entry('gone', 'lost'),
          entry('wrong pair', 'pets', 'snacks'),
        ],
        saved_titles: [entry('not main', 'snacks')],
        loans: [{ id: 'car', counted_category_id: 'lost', interest_category_id: 'snacks' }],
      }),
    ).toEqual([
      'category vet: lost is gone',
      'category crisps: third level',
      'entry gone: lost is gone',
      'entry wrong pair: snacks is not under pets',
      'saved title not main: snacks is not a main Category',
      'loan car: lost is gone',
      'loan car interest: snacks is not a main Category',
    ]);
  });
});
