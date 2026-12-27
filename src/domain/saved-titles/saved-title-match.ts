import type { Category, CategoryId } from '../categories/category';
import type { CategoryPair } from '../categories/level-move';
import { nameKey } from '../name-key';
import type { SavedTitle } from './saved-title';

function rank(a: SavedTitle, b: SavedTitle): number {
  if (a.matchMode !== b.matchMode) return a.matchMode === 'exact' ? -1 : 1;
  const lenDiff = nameKey(b.pattern).length - nameKey(a.pattern).length;
  if (lenDiff !== 0) return lenDiff;
  if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
  if (a.createdAt !== b.createdAt) return a.createdAt - b.createdAt;
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
}

/** The Category a title points to, or null. Rules with an archived or missing Category are skipped. */
export function matchSavedTitle(
  title: string,
  rules: readonly SavedTitle[],
  categories: readonly Category[],
): CategoryPair | null {
  const key = nameKey(title);
  if (key === '') return null;
  const usable = (id: CategoryId): boolean => {
    const c = categories.find((x) => x.id === id);
    return c !== undefined && !c.isArchived;
  };
  const hits = rules
    .filter((r) => {
      const p = nameKey(r.pattern);
      if (p === '' || !usable(r.categoryId)) return false;
      return r.matchMode === 'exact' ? key === p : key.includes(p);
    })
    .sort(rank);
  const best = hits[0];
  if (!best) return null;
  const sub = best.subcategoryId !== null && usable(best.subcategoryId) ? best.subcategoryId : null;
  return { categoryId: best.categoryId, subcategoryId: sub };
}

/** Rules whose pattern contains the text: starting with it first, then higher sort order, then id. */
export function suggestSavedTitles(text: string, rules: readonly SavedTitle[]): SavedTitle[] {
  const key = nameKey(text);
  if (key === '') return [];
  return rules
    .filter((r) => nameKey(r.pattern).includes(key))
    .sort((a, b) => {
      const sa = nameKey(a.pattern).startsWith(key);
      const sb = nameKey(b.pattern).startsWith(key);
      if (sa !== sb) return sa ? -1 : 1;
      if (a.sortOrder !== b.sortOrder) return b.sortOrder - a.sortOrder;
      return a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
    });
}
