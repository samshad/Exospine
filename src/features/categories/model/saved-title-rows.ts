import {
  categoryPathLabel,
  nameKey,
  type Category,
  type SavedTitle,
  type SavedTitleId,
} from '@/domain';

export interface SavedTitleRowData {
  readonly id: SavedTitleId;
  readonly pattern: string;
  readonly exact: boolean;
  /** "Category › Subcategory", or null when the Category cannot be found. */
  readonly path: string | null;
}

/** Saved Titles A to Z by pattern, narrowed to those containing the search text (case and spaces ignored). */
export function buildSavedTitleRows(
  rules: readonly SavedTitle[],
  categories: readonly Category[],
  search: string,
): SavedTitleRowData[] {
  const needle = nameKey(search);
  return rules
    .filter((rule) => nameKey(rule.pattern).includes(needle))
    .toSorted((a, b) => {
      const byPattern = nameKey(a.pattern).localeCompare(nameKey(b.pattern));
      return byPattern !== 0 ? byPattern : a.id.localeCompare(b.id);
    })
    .map((rule) => ({
      id: rule.id,
      pattern: rule.pattern,
      exact: rule.matchMode === 'exact',
      path: categoryPathLabel(rule.categoryId, rule.subcategoryId, categories),
    }));
}
