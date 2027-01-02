import { type BookId, bookOrHome, HOME_BOOK_ID } from '../books/book';
import { addMonths } from '../dates/add-months';
import { addDays, type CivilDate } from '../dates/civil-date';
import type { CategoryKind } from '../entries/entry-facts';
import { type Category, type CategoryId, subcategoriesOf } from './category';

/** What the Category choice knows about this person's own use. */
export interface CategoryHelp {
  /** How many recorded Entries name the main Category in the last 12 months. */
  readonly recent: ReadonlyMap<CategoryId, number>;
  /** Every main Category that any Entry names, Scheduled and skipped ones too; null while that is not known. */
  readonly everUsed: ReadonlySet<CategoryId> | null;
  /** Whether an active business Book exists; true while that is not known. */
  readonly hasBusinessBook: boolean;
}

/** Nothing known yet: a business Book counts as there and the use as unknown, so nothing is hidden. */
export const NO_CATEGORY_HELP: CategoryHelp = {
  recent: new Map(),
  everUsed: null,
  hasBusinessBook: true,
};

/** The 12 months that end today, both ends included. */
export function recentUseRange(today: CivilDate): {
  readonly from: CivilDate;
  readonly to: CivilDate;
} {
  return { from: addDays(addMonths(today, -12), 1), to: today };
}

export const FIRST_CHOICES_LIMIT = 8;

export const BUSINESS_COSTS = 'cat-business-costs' as CategoryId;

/**
 * The Categories shown before "More", in the order of `pickable` (the main Categories on offer,
 * without hidden ones): the most used of the open ones, and the chosen one. A `lead` replaces them.
 * `value` is a main Category; for a chosen Subcategory the caller passes its Category.
 */
export function firstChoices(
  pickable: readonly Category[],
  value: CategoryId | null,
  { recent, lead }: { readonly recent: CategoryHelp['recent']; readonly lead: Category | null },
): Category[] {
  const chosen = pickable.find((category) => category.id === value);
  if (lead) return chosen && chosen.id !== lead.id ? [lead, chosen] : [lead];
  const uses = (category: Category): number => recent.get(category.id) ?? 0;
  const most = new Set(
    pickable
      .filter((category) => !category.isArchived)
      .toSorted((a, b) => uses(b) - uses(a))
      .slice(0, FIRST_CHOICES_LIMIT),
  );
  const shown = pickable.filter((category) => most.has(category));
  if (chosen && !most.has(chosen)) shown.push(chosen);
  return shown;
}

/** Business Costs, for an Expense in a business Book while it is on offer; else null. */
export function leadCategory(
  pickable: readonly Category[],
  kind: CategoryKind,
  bookId: BookId | null,
): Category | null {
  if (kind !== 'expense' || bookOrHome(bookId) === HOME_BOOK_ID) return null;
  const lead = pickable.find((category) => category.id === BUSINESS_COSTS);
  return lead?.parentId === null && lead.kind === kind && !lead.isArchived ? lead : null;
}

/**
 * What to leave out without a business Book: Business Costs, unless `keep` (stored, picked, limited
 * or watched) names it or a Subcategory of it, or `filter` is set and an Entry ever used it or that
 * is not known. `categories` holds every Category, archived ones too, or a kept archived Subcategory
 * is not known as one of Business Costs.
 */
export function hiddenCategories(
  categories: readonly Category[],
  help: CategoryHelp,
  { keep, filter }: { readonly keep: Iterable<CategoryId>; readonly filter: boolean },
): ReadonlySet<CategoryId> {
  const nothing = new Set<CategoryId>();
  const usedOrUnknown = help.everUsed === null || help.everUsed.has(BUSINESS_COSTS);
  if (help.hasBusinessBook || (filter && usedOrUnknown)) return nothing;
  if (!categories.some((c) => c.id === BUSINESS_COSTS && c.parentId === null)) return nothing;
  const family = new Set(subcategoriesOf(BUSINESS_COSTS, categories).map((c) => c.id)).add(
    BUSINESS_COSTS,
  );
  for (const id of keep) if (family.has(id)) return nothing;
  return new Set([BUSINESS_COSTS]);
}

/** Without each hidden Category and every Subcategory under one; the order stays. */
export function withoutHidden(
  categories: readonly Category[],
  hidden: ReadonlySet<CategoryId>,
): Category[] {
  return categories.filter(
    (c) => !hidden.has(c.id) && (c.parentId === null || !hidden.has(c.parentId)),
  );
}

/**
 * The Categories that a form offers. `keep` holds the chosen and the stored Category, so a stored
 * Business Costs stays a choice, also after the person clears it in the open form. `categories`
 * holds every Category, archived ones too.
 */
export function formCategories(
  categories: readonly Category[],
  help: CategoryHelp,
  keep: readonly (CategoryId | null)[],
): Category[] {
  const kept = keep.filter((id) => id !== null);
  return withoutHidden(
    categories,
    hiddenCategories(categories, help, { keep: kept, filter: false }),
  );
}
