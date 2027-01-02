/** What "Suggested categories" offers a person (R28 to R30, plan §8). */
import type { Category } from '@/domain';
import { describe, expect, it } from 'vitest';

import { category } from '../../../__tests__/standard-entry-fixtures';
import { suggestions } from '../suggestions';
import { FULL_LIST, id, OLD_TWELVE, withChanged } from './people';

const PETS = [
  'Pet food',
  'Vet',
  'Pet medicine',
  'Pet insurance',
  'Grooming',
  'Boarding and sitting',
  'Pet supplies',
];

const offered = (rows: readonly Category[], hasBusinessBook = true) =>
  suggestions(rows, { hasBusinessBook });

/** What the person is shown for one ready-made Category; undefined when it is left out. */
const shown = (rows: readonly Category[], key: string, hasBusinessBook = true) => {
  const found = offered(rows, hasBusinessBook).find((one) => one.category.id === key);
  if (found === undefined) return undefined;
  switch (found.status) {
    case 'new':
      return { status: 'new', subs: found.subs.map((sub) => sub.name) };
    case 'partly':
      return {
        status: 'partly',
        under: found.existing.name,
        subs: found.missingSubs.map((sub) => sub.name),
      };
    case 'archived':
      return { status: 'archived' };
    case 'name-taken':
      return { status: 'name-taken', otherKind: found.otherKind };
  }
};

const own = (key: string, name: string, over: Partial<Category> = {}) =>
  category(key, { name, ...over });
const under = (parent: string) => ({ parentId: id(parent) });

describe('what is offered (R28)', () => {
  it('a person with no Categories is offered all 30, Pets with its 7 Subcategories', () => {
    expect(offered([])).toHaveLength(30);
    expect(shown([], 'cat-pets')).toEqual({ status: 'new', subs: PETS });
  });

  it('a person with the old 12 sees only the missing Subcategories under their own Categories', () => {
    expect(shown(OLD_TWELVE, 'cat-utilities')).toEqual({
      status: 'partly',
      under: 'Utilities',
      subs: [
        'Electricity',
        'Heating and gas',
        'Water and sewer',
        'Garbage and recycling',
        'Mobile phone',
        'Home phone',
        'Internet',
        'TV and cable',
      ],
    });
  });

  it('a person who has everything is offered nothing', () => {
    expect(offered(FULL_LIST)).toEqual([]);
  });

  it('a renamed built-in Category offers only what is missing, under the new name', () => {
    const rows = [
      own('cat-pets', 'Animals'),
      own('cat-pets-vet', 'Vet', under('cat-pets')),
      own('cat-pets-grooming', 'Grooming', under('cat-pets')),
    ];

    expect(shown(rows, 'cat-pets')).toEqual({
      status: 'partly',
      under: 'Animals',
      subs: ['Pet food', 'Pet medicine', 'Pet insurance', 'Boarding and sitting', 'Pet supplies'],
    });
  });

  it('a renamed or moved built-in Subcategory is not offered again', () => {
    const rows = withChanged(FULL_LIST, {
      'cat-pets-vet': { name: 'Dr. Paws' },
      'cat-pets-grooming': { parentId: id('cat-personal-care') },
    });

    expect(shown(rows, 'cat-pets')).toBeUndefined();
  });

  it('a Subcategory of the same name made by hand counts as there, in any capitals', () => {
    const rows = [own('cat-pets', 'Pets'), own('mine', 'VET', under('cat-pets'))];

    expect(shown(rows, 'cat-pets')).toMatchObject({
      subs: PETS.filter((name) => name !== 'Vet'),
    });
  });

  it.each(['cat-pets-vet', 'mine'])(
    'an archived "Vet" (id %s) under Pets is there: only the other six are offered',
    (key) => {
      const rows = [
        own('cat-pets', 'Pets'),
        own(key, 'Vet', { ...under('cat-pets'), isArchived: true }),
      ];

      expect(shown(rows, 'cat-pets')).toEqual({
        status: 'partly',
        under: 'Pets',
        subs: [
          'Pet food',
          'Pet medicine',
          'Pet insurance',
          'Grooming',
          'Boarding and sitting',
          'Pet supplies',
        ],
      });
    },
  );

  it.each(['Pets', 'PETS', 'pets'])(
    'an own Category "%s" of the same Kind counts as Pets and gets its Subcategories',
    (name) => {
      expect(shown([own('mine', name)], 'cat-pets')).toEqual({
        status: 'partly',
        under: name,
        subs: PETS,
      });
    },
  );

  it('an own Subcategory called "Pets" under another Category does not count as Pets', () => {
    const rows = [own('home', 'Home'), own('mine', 'Pets', under('home'))];

    expect(shown(rows, 'cat-pets')).toEqual({ status: 'new', subs: PETS });
  });

  it('a ready-made Category turned into a Subcategory gets no offer of its own Subcategories', () => {
    const rows = [
      own('cat-other-expense', 'Other Expense'),
      own('cat-pets', 'Pets', under('cat-other-expense')),
    ];

    expect(shown(rows, 'cat-pets')).toBeUndefined();
  });
});

describe('what cannot be picked (R29)', () => {
  it.each([
    ['the built-in one', own('cat-pets', 'Pets', { isArchived: true })],
    ['an own one of that name', own('mine', 'pets', { isArchived: true })],
  ])('an archived Category, %s, reads as archived', (_which, row) => {
    expect(shown([row], 'cat-pets')).toEqual({ status: 'archived' });
  });

  it('an income Category "Pets" blocks the expense one, and says income', () => {
    expect(shown([own('mine', 'Pets', { kind: 'income' })], 'cat-pets')).toEqual({
      status: 'name-taken',
      otherKind: 'income',
    });
  });

  it('an expense Category "Salary" blocks the income one, and says expense', () => {
    expect(shown([own('mine', 'salary')], 'cat-salary')).toEqual({
      status: 'name-taken',
      otherKind: 'expense',
    });
  });
});

describe('Business Costs (R30)', () => {
  it('without a business Book it is not offered; Business Income still is', () => {
    expect(offered([], false)).toHaveLength(29);
    expect(shown([], 'cat-business-costs', false)).toBeUndefined();
    expect(shown([], 'cat-business-income', false)).toMatchObject({ status: 'new' });
  });

  it('with a business Book it is offered with its 20 Subcategories', () => {
    const costs = shown([], 'cat-business-costs', true);

    expect(costs).toMatchObject({ status: 'new' });
    expect(costs?.subs).toHaveLength(20);
  });

  it('without a business Book an own "Business Costs" gets no offer either', () => {
    expect(shown([own('mine', 'Business Costs')], 'cat-business-costs', false)).toBeUndefined();
  });
});
