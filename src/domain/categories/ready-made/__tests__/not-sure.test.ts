import type { Category, CategoryKind } from '@/domain';
import { describe, expect, it } from 'vitest';

import { notSure } from '../stand-ins';
import { FULL_LIST, OLD_TWELVE, withChanged } from './people';

/** The id picked and the id of its Category, or null when there is no row. */
const picked = (rows: readonly Category[], kind: CategoryKind, level: 'main' | 'both') => {
  const match = notSure(rows, kind, level);
  return match === null ? null : [match.category.id, match.parent?.id ?? null];
};

const without = (rows: readonly Category[], ...gone: string[]) =>
  rows.filter((row) => !gone.includes(row.id));

describe.each([
  ['expense', 'cat-other-expense', 'income', 'cat-other-income'],
  ['income', 'cat-other-income', 'expense', 'cat-other-expense'],
] as const)('"Not sure" for an %s (R12)', (kind, main, otherKind, otherMain) => {
  const sub = `${main}-not-sure`;

  it('with the full list it picks the Subcategory "Not sure" with its Category (R12)', () => {
    const match = notSure(FULL_LIST, kind, 'both');

    expect(picked(FULL_LIST, kind, 'both')).toEqual([sub, main]);
    expect(match?.category.name).toBe('Not sure');
  });

  it('where only main Categories are kept it picks the Other one (R12)', () => {
    expect(picked(FULL_LIST, kind, 'main')).toEqual([main, null]);
  });

  it.each(['main', 'both'] as const)('with the old 12, level %s, the Other one (R12)', (level) => {
    expect(picked(OLD_TWELVE, kind, level)).toEqual([main, null]);
  });

  it('with the Subcategory deleted it picks the Other one (R12)', () => {
    expect(picked(without(FULL_LIST, sub), kind, 'both')).toEqual([main, null]);
  });

  it('with the Subcategory archived it picks the Other one (R12)', () => {
    const rows = withChanged(FULL_LIST, { [sub]: { isArchived: true } });

    expect(picked(rows, kind, 'both')).toEqual([main, null]);
  });

  it.each(['main', 'both'] as const)(
    'with the Other one deleted, level %s, no row (R12)',
    (level) => {
      const old = without(OLD_TWELVE, main);
      const full = without(FULL_LIST, main, sub);

      expect(picked(old, kind, level)).toBeNull();
      expect(picked(full, kind, level)).toBeNull();
      expect(picked(old, otherKind, level)).toEqual([otherMain, null]);
    },
  );

  it.each(['main', 'both'] as const)(
    'with the Other one archived, level %s, no row (R12)',
    (level) => {
      const old = withChanged(OLD_TWELVE, { [main]: { isArchived: true } });
      const full = withChanged(FULL_LIST, {
        [main]: { isArchived: true },
        [sub]: { isArchived: true },
      });

      expect(picked(old, kind, level)).toBeNull();
      expect(picked(full, kind, level)).toBeNull();
      expect(picked(old, otherKind, level)).toEqual([otherMain, null]);
    },
  );
});

describe('"Not sure" after Other Expense was changed to Income (R12)', () => {
  const asIncome = (rows: readonly Category[]) =>
    rows.map((row) =>
      row.id === 'cat-other-expense' || row.parentId === 'cat-other-expense'
        ? { ...row, kind: 'income' as const }
        : row,
    );

  it.each(['main', 'both'] as const)('there is no Expense row, level %s (R12)', (level) => {
    expect(picked(asIncome(OLD_TWELVE), 'expense', level)).toBeNull();
    expect(picked(asIncome(FULL_LIST), 'expense', level)).toBeNull();
  });

  it('Income still picks its own "Not sure" (R12)', () => {
    expect(picked(asIncome(FULL_LIST), 'income', 'both')).toEqual([
      'cat-other-income-not-sure',
      'cat-other-income',
    ]);
  });
});
