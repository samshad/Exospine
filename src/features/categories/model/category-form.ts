import {
  type Category,
  type CategoryKind,
  findCategoryNameClash,
  parseCategoryId,
  validateCategory,
} from '@/domain';

import { mainClashText, NAME_NOTE, PARENT_NOTE, subClashText } from './category-messages';

export type CategoryLevel = 'main' | 'sub';

export interface CategoryForm {
  readonly name: string;
  /** False while the name may still be replaced by an icon's suggestion. */
  readonly nameTouched: boolean;
  readonly icon: string | null;
  readonly level: CategoryLevel;
  readonly parentId: string | null;
  readonly kind: CategoryKind;
  readonly colour: number | null;
}

/** A new Category; opened from a parent it is a Subcategory of it, in its Kind. */
export function initialNewForm(parent: Category | null): CategoryForm {
  return {
    name: '',
    nameTouched: false,
    icon: null,
    level: parent === null ? 'main' : 'sub',
    parentId: parent?.id ?? null,
    kind: parent?.kind ?? 'expense',
    colour: null,
  };
}

export function formFromCategory(category: Category): CategoryForm {
  return {
    name: category.name,
    nameTouched: true,
    icon: category.icon,
    level: category.parentId === null ? 'main' : 'sub',
    parentId: category.parentId,
    kind: category.kind,
    colour: category.colour,
  };
}

export function isFormDirty(form: CategoryForm, initial: CategoryForm): boolean {
  return (
    form.name !== initial.name ||
    form.icon !== initial.icon ||
    form.level !== initial.level ||
    form.parentId !== initial.parentId ||
    form.kind !== initial.kind ||
    form.colour !== initial.colour
  );
}

/**
 * True when Save has to write the Kind: the person touched it, and it is not the one the form
 * `began` with (or last saved), or not the one stored as the screen knows it.
 */
export function switchesKind(
  kind: CategoryKind,
  { touched, began, stored }: { touched: boolean; began: CategoryKind; stored: CategoryKind },
): boolean {
  return touched && (kind !== began || kind !== stored);
}

/** The status note that blocks Save, or null when the form is complete. */
export function formNote(form: CategoryForm): string | null {
  if (form.name.trim() === '') return NAME_NOTE;
  if (form.level === 'sub' && form.parentId === null) return PARENT_NOTE;
  return null;
}

export interface BuildContext {
  readonly categories: readonly Category[];
  readonly stored: Category | null;
  readonly newId: string;
}

export type BuiltCategory =
  | { ok: true; category: Category; parent: Category | null }
  | { ok: false; nameError: string | null };

/** Checks the form and builds the Category; a stored one keeps its emoji, order and archive flag. */
export function buildCategory(form: CategoryForm, context: BuildContext): BuiltCategory {
  const { categories, stored } = context;
  const name = form.name.trim();
  const parent =
    form.level === 'sub' ? (categories.find((c) => c.id === form.parentId) ?? null) : null;
  const id = parseCategoryId(stored?.id ?? context.newId);
  if (!id.ok || (form.level === 'sub' && parent === null)) return { ok: false, nameError: null };
  const parentId = parent?.id ?? null;
  const clash = findCategoryNameClash({ id: id.value, name, parentId }, categories);
  if (clash !== null) {
    return {
      ok: false,
      nameError: parent === null ? mainClashText(name) : subClashText(parent.name, name),
    };
  }
  const category: Category = {
    id: id.value,
    name,
    kind: parent?.kind ?? form.kind,
    parentId,
    colour: form.colour,
    icon: form.icon,
    emoji: stored?.emoji ?? null,
    sortOrder: stored?.sortOrder ?? 0,
    isArchived: stored?.isArchived ?? false,
  };
  if (!validateCategory(category, categories).ok) return { ok: false, nameError: null };
  return { ok: true, category, parent };
}
