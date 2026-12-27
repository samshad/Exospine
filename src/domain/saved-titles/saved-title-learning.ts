import type { Category, CategoryId } from '../categories/category';
import type { UtcMillis } from '../dates/instant';
import { nameKey } from '../name-key';
import type { SavedTitle, SavedTitleId } from './saved-title';
import { findDuplicateSavedTitle } from './saved-title-validation';

export interface LearnInput {
  readonly title: string;
  readonly categoryId: CategoryId;
  readonly subcategoryId: CategoryId | null;
  readonly previous: { readonly title: string; readonly categoryId: CategoryId } | null;
  readonly rules: readonly SavedTitle[];
  readonly categories: readonly Category[];
  readonly id: SavedTitleId;
  readonly now: UtcMillis;
}

export interface LearnResult {
  readonly action: 'create' | 'update';
  readonly title: SavedTitle;
}

/** What saving an Entry teaches: null when nothing should be learned. */
export function learnSavedTitle(input: LearnInput): LearnResult | null {
  const key = nameKey(input.title);
  if (key === '') return null;
  const category = input.categories.find((c) => c.id === input.categoryId);
  if (!category || category.isArchived) return null;
  const { previous } = input;
  if (previous && nameKey(previous.title) === key && previous.categoryId === input.categoryId) {
    return null;
  }
  const existing = findDuplicateSavedTitle(input.title, input.rules, null);
  if (existing) {
    return {
      action: 'update',
      title: { ...existing, categoryId: input.categoryId, subcategoryId: input.subcategoryId },
    };
  }
  const highest = input.rules.reduce((max, r) => Math.max(max, r.sortOrder), -1);
  return {
    action: 'create',
    title: {
      id: input.id,
      pattern: input.title.trim(),
      matchMode: 'contains',
      categoryId: input.categoryId,
      subcategoryId: input.subcategoryId,
      sortOrder: highest + 1,
      createdAt: input.now,
    },
  };
}
