import type { Category, CategoryId } from '../categories/category';
import type { Entry } from '../entries/entry';
import type { CategoryKind } from '../entries/entry-facts';
import { nameKey } from '../name-key';
import type { PlanBase } from './csv-import-types';

/**
 * The Kind of a new Category when neither the person nor the file names one: money in against money
 * out when its Entries share a currency. The number of them each way decides when that money is equal
 * (all zero, say) or in several currencies, which cannot be added. A tie there is Expense.
 */
export function guessedKind(entries: readonly Entry[]): CategoryKind {
  const oneCurrency = new Set(entries.map((e) => e.currency)).size <= 1;
  let money = 0;
  let count = 0;
  for (const e of entries) {
    const sign = e.direction === 'inflow' ? 1 : -1;
    money += sign * e.amount;
    count += sign;
  }
  const balance = oneCurrency && money !== 0 ? money : count;
  return balance > 0 ? 'income' : 'expense';
}

/**
 * The new Categories with their final Kinds: the person's choice, else the file's, else the guess
 * from the Entries that will be saved. A Subcategory follows its main Category.
 */
export function withCategoryKinds(
  base: PlanBase,
  chosen: Readonly<Record<string, CategoryKind>>,
  entries: readonly Entry[],
): Category[] {
  const parentKindById = new Map<CategoryId, CategoryKind>();
  for (const c of base.newCategories) {
    if (c.parentId !== null) continue;
    const unnamed = base.guessedCategoryIds.has(c.id)
      ? guessedKind(entries.filter((e) => e.categoryId === c.id))
      : c.kind;
    // Own keys only: a Category may be named "constructor".
    const key = nameKey(c.name);
    const choice = Object.hasOwn(chosen, key) ? chosen[key] : undefined;
    parentKindById.set(c.id, choice ?? unnamed);
  }
  return base.newCategories.map((c) => {
    const kind = parentKindById.get(c.parentId ?? c.id);
    return kind && kind !== c.kind ? { ...c, kind } : c;
  });
}

/** The plan notes, plus the "Uncategorized" one when a row without a Category is saved. */
export function withUncategorizedNote(
  base: PlanBase,
  entryByRow: ReadonlyMap<number, Entry>,
): readonly string[] {
  const used = base.rows.some(
    (r) => r.categoryName === '' && entryByRow.get(r.rowNumber)?.kind === 'standard',
  );
  return used
    ? [...base.baseNotes, 'Uncategorized rows defaulted to Other Expense / Other Income']
    : base.baseNotes;
}
