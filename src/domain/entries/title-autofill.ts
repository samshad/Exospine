import type { Category } from '../categories/category';
import type { CategoryPair } from '../categories/level-move';
import type { SavedTitle } from '../saved-titles/saved-title';
import { matchSavedTitle } from '../saved-titles/saved-title-match';
import type { CategoryKind } from './entry-facts';

export interface TitleFillState {
  /** The Category now set came from a Saved Title, not from the person. */
  readonly categoryWasAutoFilled: boolean;
  /** The person has typed in the title since the editor opened. */
  readonly titleChanged: boolean;
  readonly isNew: boolean;
}

/**
 * The Saved Titles that may fill or be suggested for a mode's Kind: the rule's Category exists,
 * is not archived (02 §4.14.1) and is of that Kind.
 */
export function savedTitlesOfKind(
  kind: CategoryKind,
  rules: readonly SavedTitle[],
  categories: readonly Category[],
): SavedTitle[] {
  return rules.filter((rule) => {
    const category = categories.find((c) => c.id === rule.categoryId);
    return category !== undefined && !category.isArchived && category.kind === kind;
  });
}

/**
 * The Category a typed title should fill, or null to leave things alone. Only Saved Titles of
 * the mode's Kind count; a hand-picked Category is never replaced; an existing Entry is only
 * touched once its title has changed.
 */
export function autoFillCategory(
  title: string,
  kind: CategoryKind,
  current: CategoryPair | null,
  state: TitleFillState,
  rules: readonly SavedTitle[],
  categories: readonly Category[],
): CategoryPair | null {
  if (!state.isNew && !state.titleChanged) return null;
  if (current !== null && !state.categoryWasAutoFilled) return null;
  return matchSavedTitle(
    title,
    savedTitlesOfKind(kind, rules, categories),
    categories.filter((category) => category.kind === kind),
  );
}
