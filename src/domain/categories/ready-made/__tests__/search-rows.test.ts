import type { Category, CategoryKind } from '@/domain';
import { describe, expect, it } from 'vitest';

import { category } from '../../../__tests__/standard-entry-fixtures';
import {
  BUSINESS_COSTS_HIDDEN,
  FULL_LIST,
  id,
  labels,
  NOTHING_HIDDEN,
  OLD_TWELVE,
  search as searchWith,
  withChanged,
} from './people';

/** These tests name the Kind each time, and hide nothing unless they say so. */
const search = (
  rows: readonly Category[],
  text: string,
  kind: CategoryKind | null,
  more: { hidden?: ReadonlySet<Category['id']>; archived?: boolean } = {},
) => searchWith(rows, text, { kind, hidden: NOTHING_HIDDEN, ...more });

const ids = (...args: Parameters<typeof search>): string[] =>
  search(...args).map((match) => match.category.id);

const names = (...args: Parameters<typeof search>): string[] => labels(search(...args));

describe('one Kind or both (R5, R9)', () => {
  it.each(['insurance', 'gift', 'alimony'])(
    'a choice for one Kind never shows a row of the other, as for "%s" (R9)',
    (word) => {
      const kindsOf = (kind: CategoryKind | null) =>
        new Set(search(FULL_LIST, word, kind).map((match) => match.category.kind));

      expect(kindsOf('expense')).toEqual(new Set(['expense']));
      expect(kindsOf('income')).toEqual(new Set(['income']));
      expect(kindsOf(null)).toEqual(new Set(['expense', 'income']));
    },
  );

  it('searching both Kinds, "car insurance" shows no Income row (R3)', () => {
    const matches = search(FULL_LIST, 'car insurance', null);

    expect(labels(matches)).toContain('Car insurance in Car');
    expect(matches.filter((match) => match.category.kind === 'income')).toEqual([]);
  });

  it('a word of both Kinds shows Expense before Income (R5)', () => {
    expect(names(FULL_LIST, 'alimony', null)).toEqual([
      'Spousal support paid in Bank, Tax and Legal',
      'Spousal support received in Family and Gifts',
    ]);
  });

  it('at an equal score a main Category stands before a Subcategory (R5)', () => {
    expect(names(FULL_LIST, 'misc', null)).toEqual([
      'Other Expense',
      'Other Income',
      'Cash spent in Other Expense',
    ]);
  });

  it('own Categories of one name stand main first, then Expense before Income (R5)', () => {
    const own = [
      category('sub-in', { name: 'Zorbing', kind: 'income', parentId: id('cat-salary') }),
      category('sub-out', { name: 'Zorbing', parentId: id('cat-health'), sortOrder: 1 }),
      category('main-in', { name: 'Zorbing', kind: 'income', sortOrder: 20 }),
      category('main-out', { name: 'Zorbing', sortOrder: 21 }),
    ];

    expect(ids([...own, ...OLD_TWELVE], 'zorbing', null)).toEqual([
      'main-out',
      'main-in',
      'sub-out',
      'sub-in',
    ]);
  });

  it('each match comes with its Category, and a main Category with none (R5)', () => {
    const matches = [
      ...search(FULL_LIST, 'veterinary', 'expense'),
      ...search(FULL_LIST, 'pet', null),
    ];

    for (const match of matches) {
      const parent = FULL_LIST.find((row) => row.id === match.category.parentId) ?? null;
      expect(match.parent).toEqual(parent);
    }
    expect(labels(matches)).toContain('Vet in Pets');
    expect(labels(matches)).toContain('Pets');
  });
});

describe('Business Costs without a business Book (R22)', () => {
  const ofBusinessCosts = (found: readonly string[]) =>
    found.filter((key) => key.startsWith('cat-business-costs'));

  describe.each([
    ['as the app hides it', BUSINESS_COSTS_HIDDEN],
    ['with only the main Category in the set', new Set([id('cat-business-costs')])],
  ])('hidden %s', (_how, hidden) => {
    it.each([
      ['marketing', 'cat-business-costs-advertising'],
      ['Advertising', 'cat-business-costs-advertising'],
      ['Business meals', 'cat-business-costs-business-meals'],
      ['Business Costs', 'cat-business-costs'],
    ])('"%s" finds nothing of Business Costs (R22)', (text, expected) => {
      for (const kind of ['expense', null] as const) {
        expect(ids(FULL_LIST, text, kind)).toContain(expected);
        expect(ofBusinessCosts(ids(FULL_LIST, text, kind, { hidden }))).toEqual([]);
        expect(ofBusinessCosts(ids(FULL_LIST, text, kind, { hidden, archived: true }))).toEqual([]);
      }
    });
  });
});

describe('archived Categories (R11, R19)', () => {
  const sailing = category('own-sail', { name: 'Sailing', isArchived: true, sortOrder: 30 });
  const withSailing = [...OLD_TWELVE, sailing];
  const vetArchived = withChanged(FULL_LIST, { 'cat-pets-vet': { isArchived: true } });
  const carArchived = [
    ...OLD_TWELVE,
    category('cat-car', { name: 'Car', isArchived: true, sortOrder: 30 }),
  ];

  it('an archived Category is found only when archived ones are asked for (R19)', () => {
    for (const kind of ['expense', null] as const) {
      expect(ids(withSailing, 'sailing', kind)).toEqual([]);
      expect(ids(withSailing, 'sailing', kind, { archived: false })).toEqual([]);
      expect(ids(withSailing, 'sailing', kind, { archived: true })).toEqual(['own-sail']);
    }
  });

  it('asking for archived ones finds a ready-made one by its name, not its words (R19)', () => {
    expect(ids(FULL_LIST, 'veterinary', 'expense')).toContain('cat-pets-vet');
    expect(ids(vetArchived, 'vet', 'expense')).not.toContain('cat-pets-vet');
    expect(ids(vetArchived, 'vet', 'expense', { archived: false })).not.toContain('cat-pets-vet');
    expect(ids(vetArchived, 'vet', 'expense', { archived: true })).toContain('cat-pets-vet');
    expect(ids(vetArchived, 'veterinary', 'expense', { archived: true })).not.toContain(
      'cat-pets-vet',
    );
  });

  it('the words of an archived ready-made Subcategory lead to its Category (R11)', () => {
    expect(names(vetArchived, 'veterinary', 'expense')).toEqual(['Pets']);
  });

  it('the words of an archived ready-made Category lead to the place R11 names (R11)', () => {
    expect(names(carArchived, 'auto', 'expense')).toEqual(['Transport']);
    expect(names(carArchived, 'petrol', 'expense')).toEqual(['Transport']);
    expect(ids(carArchived, 'car', 'expense', { archived: true })).toContain('cat-car');
    expect(ids(carArchived, 'auto', 'expense', { archived: true })).not.toContain('cat-car');
  });
});

describe('renamed and own Categories (R2, R11)', () => {
  it('a renamed Subcategory is found by its search words and its new name (R2)', () => {
    const renamed = withChanged(FULL_LIST, { 'cat-pets-vet': { name: 'Animal clinic' } });

    expect(names(renamed, 'veterinary', 'expense')).toEqual(['Animal clinic in Pets']);
    expect(names(renamed, 'animal clinic', 'expense')[0]).toBe('Animal clinic in Pets');
  });

  it('a renamed main Category of the old 12 is found the same way (R2)', () => {
    const renamed = withChanged(OLD_TWELVE, { 'cat-health': { name: 'Wellbeing' } });

    expect(names(renamed, 'medical', 'expense')).toEqual(['Wellbeing']);
    expect(names(renamed, 'wellbeing', 'expense')).toEqual(['Wellbeing']);
  });

  it('an own Category with a ready-made name and Kind gets its search words (R11)', () => {
    const own = [...OLD_TWELVE, category('own-pets', { name: 'Pets', sortOrder: 30 })];

    expect(ids(own, 'dog', 'expense')).toEqual(['own-pets']);
    expect(ids(own, 'dog', null)).toEqual(['own-pets']);
  });

  it('an own Category with that name and the other Kind gets no words (R11)', () => {
    const own = [
      ...OLD_TWELVE,
      category('own-pets', { name: 'Pets', kind: 'income', sortOrder: 30 }),
    ];

    expect(ids(own, 'pets', 'income')).toEqual(['own-pets']);
    expect(ids(own, 'dog', 'income')).toEqual([]);
    expect(ids(own, 'dog', null)).not.toContain('own-pets');
  });

  it('searching leaves the list of Categories as it was (R1)', () => {
    const rows = [...FULL_LIST].reverse().map((row) => Object.freeze({ ...row }));
    const before = rows.map((row) => ({ ...row }));
    Object.freeze(rows);

    for (const text of ['insurance', 'misc', 'surance', 'haircutt downtown', '']) {
      search(rows, text, null, { hidden: BUSINESS_COSTS_HIDDEN, archived: true });
      search(rows, text, 'expense');
    }

    expect(rows).toEqual(before);
  });
});
