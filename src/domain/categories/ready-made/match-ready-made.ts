import { nameKey } from '../../name-key';
import { bySortOrder } from '../../sort-order';
import type { Category, CategoryId } from '../category';
import { READY_MADE } from './list';

/** The person's Category for each ready-made id that has one, Categories and Subcategories alike. */
export type ReadyMadeMatches = ReadonlyMap<CategoryId, Category>;

/** Neither archived nor under a Category that is archived or missing. */
export function liveCategories(categories: readonly Category[]): Category[] {
  const mains = new Set(
    categories.filter((c) => c.parentId === null && !c.isArchived).map((c) => c.id),
  );
  return categories.filter((c) => !c.isArchived && (c.parentId === null || mains.has(c.parentId)));
}

/**
 * Matches the ready-made Categories to the person's own: by id wherever it stands, else by name,
 * among main Categories of the same Kind or directly under the matched Category.
 */
export function matchReadyMade(categories: readonly Category[]): ReadyMadeMatches {
  const byId = new Map<CategoryId, Category>();
  const byPlace = new Map<string, Category>();
  // Last one wins in a Map, so go backwards through the list order.
  for (const c of liveCategories(categories).toSorted(bySortOrder).toReversed()) {
    byId.set(c.id, c);
    byPlace.set(`${c.parentId ?? c.kind}/${nameKey(c.name)}`, c);
  }

  const matches = new Map<CategoryId, Category>();
  for (const ready of READY_MADE) {
    const main = byId.get(ready.id) ?? byPlace.get(`${ready.kind}/${nameKey(ready.name)}`);
    if (main) matches.set(ready.id, main);
    for (const sub of ready.subs) {
      const own = byId.get(sub.id) ?? (main && byPlace.get(`${main.id}/${nameKey(sub.name)}`));
      if (own) matches.set(sub.id, own);
    }
  }
  return matches;
}
