import {
  type Category,
  type CategoryMergeRefusal,
  countedLabel,
  ENTRIES_USAGE_LABEL,
  isSubcategory,
  SAVED_TITLES_USAGE_LABEL,
} from '@/domain';
import { mergeConfirmBodyText } from '@/shared/lib/merge-texts';

export const NAME_NOTE = 'Enter a category name';
export const PARENT_NOTE = 'Choose a parent category';
export const LOAD_FAILED_TEXT = 'Could not open the category.';
export const DISCARD_TEXT = 'You have unsaved changes in this category.';
export { SAVED_TEXT } from '@/shared/lib/common-texts';

export function editorTitle(editing: boolean, isSub: boolean): string {
  const noun = isSub ? 'subcategory' : 'category';
  return `${editing ? 'Edit' : 'New'} ${noun}`;
}

export function mainClashText(name: string): string {
  return `A category called "${name}" already exists.`;
}

export function subClashText(parent: string, name: string): string {
  return `${parent} already has a subcategory called "${name}"`;
}

export function subCreatedText(name: string, parent: string): string {
  return `Subcategory Created: ${name} → ${parent}`;
}

export function saveFailedText(name: string): string {
  return `Couldn't save ${name}. Nothing was changed.`;
}

export function archivedText(name: string, subcategories: number): string {
  if (subcategories === 0) return `${name} archived`;
  const noun = subcategories === 1 ? 'subcategory' : 'subcategories';
  return `${name} and ${String(subcategories)} ${noun} archived`;
}

export function unarchivedText(name: string): string {
  return `${name} unarchived`;
}

export function archiveFailedText(name: string): string {
  return `Couldn't archive ${name}. Nothing was changed.`;
}

export function unarchiveFailedText(name: string): string {
  return `Couldn't unarchive ${name}. Nothing was changed.`;
}

export function undoFailedText(name: string): string {
  return `Couldn't undo. ${name} stays archived.`;
}

/** What a delete removes: a main Category or one of its Subcategories. */
export type DeleteKind = 'category' | 'subcategory';

export function deleteKindOf(category: Category): DeleteKind {
  return isSubcategory(category) ? 'subcategory' : 'category';
}

export function deleteSubcategoryLabel(name: string): string {
  return `Delete subcategory ${name}`;
}

export const MERGE_FAILED_TEXT = 'Could not merge categories';
/** Stands alone, without the title above. */
export const MERGE_UNCHECKED_TEXT =
  "Couldn't check if the merge was saved. Look at your categories before you merge again.";

export function mergeActionLabel(category: Category): string {
  return isSubcategory(category) ? 'Merge Subcategory…' : 'Merge Category…';
}

export function mergeEmptyText(category: Category): string {
  const noun = isSubcategory(category) ? 'subcategories' : 'categories';
  return `No other ${category.kind} ${noun} to merge into.`;
}

export function mergeConfirmBody(source: string, target: string): string {
  return mergeConfirmBodyText('in', source, target);
}

function mergeSubcategoriesLine(target: string): string {
  return `Subcategories with the same name join; the others move under ${target}.`;
}

/** What the merge moves besides Subcategories: `12 entries and 1 Saved Title move.`; '' at zero. */
function mergeCountLine(entries: number, titles: number): string {
  const parts = [
    ...(entries > 0 ? [countedLabel(entries, ENTRIES_USAGE_LABEL)] : []),
    ...(titles > 0 ? [countedLabel(titles, SAVED_TITLES_USAGE_LABEL)] : []),
  ];
  if (parts.length === 0) return '';
  // The verb follows the count: one part of 1 reads `1 entry moves.` (owner, 2026-12-15).
  const verb = parts.length === 1 && (entries === 1 || titles === 1) ? 'moves' : 'move';
  return `${parts.join(' and ')} ${verb}.`;
}

/**
 * The confirm's lines under the body: the Subcategories line when a main source has any
 * (archived too), then the count line, left out when nothing moves.
 */
export function mergeConfirmLines(
  target: string,
  hasSubcategories: boolean,
  entries: number,
  titles: number,
): string[] {
  const count = mergeCountLine(entries, titles);
  return [
    ...(hasSubcategories ? [mergeSubcategoriesLine(target)] : []),
    ...(count === '' ? [] : [count]),
  ];
}

/** Why a refused merge was refused (OD1); `target` reads as the picker showed it. */
export function mergeRefusalText(refusal: CategoryMergeRefusal, target: string): string {
  if (refusal === 'target-archived') return `${target} is archived.`;
  if (refusal === 'missing') return 'The category no longer exists.';
  return "These categories can't be merged.";
}

export const LOAD_FAILED_LIST_TEXT = 'Could not load your categories.';
