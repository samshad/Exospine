import type { CategoryKind } from '../../entries/entry-facts';
import { type CategoryId, parseCategoryId } from '../category';
import rows from './ready-made-categories.json';

export interface ReadyMadeSubcategory {
  readonly id: CategoryId;
  readonly name: string;
  /** Everyday words that find it, separated by spaces. */
  readonly words: string;
}

export interface ReadyMadeCategory {
  readonly id: CategoryId;
  readonly name: string;
  readonly kind: CategoryKind;
  readonly icon: string;
  readonly words: string;
  readonly subs: readonly ReadyMadeSubcategory[];
}

// A bad row fails the load of this chunk, and the search field then works on names alone.
function checkedId(text: string): CategoryId {
  const id = parseCategoryId(text);
  if (!id.ok) throw new Error(`Ready-made Category with a bad id: ${text}`);
  return id.value;
}

function checked(row: (typeof rows)[number]): ReadyMadeCategory {
  const { kind } = row;
  if (kind !== 'expense' && kind !== 'income') {
    throw new Error(`Ready-made Category with a bad kind: ${row.id}`);
  }
  return {
    id: checkedId(row.id),
    name: row.name,
    kind,
    icon: row.icon,
    words: row.words,
    subs: row.subs.map((sub) => ({ id: checkedId(sub.id), name: sub.name, words: sub.words })),
  };
}

/**
 * The ready-made Categories. A row's sort order is its place in the list: from 0 within a Kind for
 * a Category, and from 0 under each Category for a Subcategory.
 */
export const READY_MADE: readonly ReadyMadeCategory[] = rows.map(checked);
