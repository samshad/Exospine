import type { CategoryKind } from '../../entries/entry-facts';
import type { Category, CategoryId } from '../category';
import { matchReadyMade } from './match-ready-made';
import type { CategoryMatch } from './search';

const id = (text: string) => text as CategoryId;

/** Who gets the words of a ready-made Category the person lacks, both by ready-made id. */
export const STAND_INS: ReadonlyMap<CategoryId, CategoryId> = new Map([
  [id('cat-car'), id('cat-transport')],
  [id('cat-house-and-garden'), id('cat-housing')],
  [id('cat-clothing'), id('cat-shopping')],
  [id('cat-hobbies-and-sports'), id('cat-entertainment')],
]);

const OTHER: Record<CategoryKind, CategoryId> = {
  expense: id('cat-other-expense'),
  income: id('cat-other-income'),
};

/** The ready-made Subcategory "Not sure" of each Kind. */
export const NOT_SURE: Record<CategoryKind, CategoryId> = {
  expense: id(`${OTHER.expense}-not-sure`),
  income: id(`${OTHER.income}-not-sure`),
};

/**
 * What "Not sure" picks: the Subcategory "Not sure" where the place takes Subcategories and the
 * person has it, else the main "Other" Category of the Kind, else nothing.
 */
export function notSure(
  categories: readonly Category[],
  kind: CategoryKind,
  level: 'main' | 'both',
): CategoryMatch | null {
  const matches = matchReadyMade(categories);
  if (level === 'both') {
    const sub = matches.get(NOT_SURE[kind]);
    if (sub?.kind === kind && sub.parentId !== null) {
      const parent = categories.find((c) => c.id === sub.parentId);
      if (parent) return { category: sub, parent };
    }
  }
  const main = matches.get(OTHER[kind]);
  return main?.kind === kind && main.parentId === null ? { category: main, parent: null } : null;
}
