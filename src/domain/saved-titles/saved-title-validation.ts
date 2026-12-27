import type { Category, CategoryId } from '../categories/category';
import { nameKey } from '../name-key';
import { err, ok, type Result } from '../result';
import type { MatchMode, SavedTitle, SavedTitleId } from './saved-title';

export interface SavedTitleDraft {
  readonly pattern: string;
  readonly matchMode: MatchMode;
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
}

export type SavedTitleProblem =
  'pattern-required' | 'category-required' | 'category-not-main' | 'subcategory-not-in-category';

/** Pattern is trimmed; needs a main Category, and a Subcategory (if any) under it. */
export function validateSavedTitle(
  draft: SavedTitleDraft,
  categories: readonly Category[],
): Result<SavedTitleDraft, SavedTitleProblem[]> {
  const pattern = draft.pattern.trim();
  const problems: SavedTitleProblem[] = [];
  if (pattern === '') problems.push('pattern-required');
  if (draft.categoryId === null) {
    problems.push('category-required');
  } else {
    const main = categories.find((c) => c.id === draft.categoryId);
    if (main?.parentId !== null) problems.push('category-not-main');
    else if (draft.subcategoryId !== null) {
      const sub = categories.find((c) => c.id === draft.subcategoryId);
      if (sub?.parentId !== main.id) problems.push('subcategory-not-in-category');
    }
  }
  if (problems.length > 0) return err(problems);
  return ok({ ...draft, pattern });
}

/** Another rule with the same pattern (case and outer spaces ignored). */
export function findDuplicateSavedTitle(
  pattern: string,
  rules: readonly SavedTitle[],
  editingId: SavedTitleId | null,
): SavedTitle | null {
  const key = nameKey(pattern);
  return rules.find((r) => r.id !== editingId && nameKey(r.pattern) === key) ?? null;
}
