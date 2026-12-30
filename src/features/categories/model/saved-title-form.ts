import {
  type Category,
  type CategoryId,
  findDuplicateSavedTitle,
  type MatchMode,
  type SavedTitle,
  type SavedTitleId,
  utcMillis,
  validateSavedTitle,
} from '@/domain';

import { CATEGORY_ERROR, PATTERN_ERROR, SUBCATEGORY_ERROR } from './saved-title-messages';

export interface SavedTitleForm {
  readonly pattern: string;
  readonly matchMode: MatchMode;
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
}

export const EMPTY_FORM: SavedTitleForm = {
  pattern: '',
  matchMode: 'contains',
  categoryId: null,
  subcategoryId: null,
};

export function formFromSavedTitle(title: SavedTitle): SavedTitleForm {
  return {
    pattern: title.pattern,
    matchMode: title.matchMode,
    categoryId: title.categoryId,
    subcategoryId: title.subcategoryId,
  };
}

export function isFormDirty(form: SavedTitleForm, initial: SavedTitleForm): boolean {
  return (
    form.pattern !== initial.pattern ||
    form.matchMode !== initial.matchMode ||
    form.categoryId !== initial.categoryId ||
    form.subcategoryId !== initial.subcategoryId
  );
}

export interface FormErrors {
  readonly pattern: string | null;
  readonly category: string | null;
  readonly subcategory: string | null;
  /** The rule that already owns this title; the editor offers to open it. */
  readonly duplicate: SavedTitle | null;
}

export const NO_ERRORS: FormErrors = {
  pattern: null,
  category: null,
  subcategory: null,
  duplicate: null,
};

export type BuiltSavedTitle = { ok: true; title: SavedTitle } | { ok: false; errors: FormErrors };

/** Checks the form; a stored rule keeps its place in the list and its creation time. */
export function buildSavedTitle(
  form: SavedTitleForm,
  context: {
    rules: readonly SavedTitle[];
    categories: readonly Category[];
    stored: SavedTitle | null;
    newId: SavedTitleId;
    now: number;
  },
): BuiltSavedTitle {
  const { rules, categories, stored } = context;
  const checked = validateSavedTitle(form, categories);
  if (!checked.ok) {
    const hasCategoryError =
      checked.error.includes('category-required') || checked.error.includes('category-not-main');
    const hasSubcategoryError =
      !hasCategoryError && checked.error.includes('subcategory-not-in-category');
    return {
      ok: false,
      errors: {
        ...NO_ERRORS,
        pattern: checked.error.includes('pattern-required') ? PATTERN_ERROR : null,
        category: hasCategoryError ? CATEGORY_ERROR : null,
        subcategory: hasSubcategoryError ? SUBCATEGORY_ERROR : null,
      },
    };
  }
  const { pattern, matchMode, categoryId, subcategoryId } = checked.value;
  const duplicate = findDuplicateSavedTitle(pattern, rules, stored?.id ?? null);
  if (duplicate !== null || categoryId === null) {
    return { ok: false, errors: { ...NO_ERRORS, duplicate } };
  }
  return {
    ok: true,
    title: {
      id: stored?.id ?? context.newId,
      pattern,
      matchMode,
      categoryId,
      subcategoryId,
      // A new rule's place is set by the database, at the end of the list.
      sortOrder: stored?.sortOrder ?? 0,
      createdAt: stored?.createdAt ?? utcMillis(context.now),
    },
  };
}
