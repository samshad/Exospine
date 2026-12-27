import type { Category } from '../categories/category';
import { toCountableEntry, type Entry } from './entry';
import type { CategoryKind, CountableEntry } from './entry-facts';

/** Maps a Category id to its Kind; the result reads null when the Entry has none or it is unknown. */
export function kindOf(
  categories: readonly Category[],
): (entry: Pick<Entry, 'categoryId'>) => CategoryKind | null {
  const kinds = new Map<string, CategoryKind>(categories.map((c) => [c.id, c.kind]));
  return (entry) => (entry.categoryId === null ? null : (kinds.get(entry.categoryId) ?? null));
}

/** The Kind of each Entry's Category, for the Counting Policies; null when it has none or it is unknown. */
export function countableEntries(
  entries: readonly Entry[],
  categories: readonly Category[],
): CountableEntry[] {
  const currentKind = kindOf(categories);
  return entries.map((e) => toCountableEntry(e, currentKind(e)));
}
