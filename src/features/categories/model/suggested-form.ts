import type { CategoryId, CategoryKind } from '@/domain';
import type { SuggestedCategory } from '@/domain/categories/ready-made/suggestions';
import type { LoadState } from '@/shared/lib/load-status';

/** Ready-made ids that are ticked, Categories and Subcategories together. */
export type SuggestedTicks = ReadonlySet<CategoryId>;

export const NO_TICKS: SuggestedTicks = new Set();

export interface SuggestedData extends LoadState {
  /** Empty until Categories and Books are read. */
  readonly expense: readonly SuggestedCategory[];
  readonly income: readonly SuggestedCategory[];
  readonly nothingLeft: boolean;
  readonly ticks: SuggestedTicks;
  readonly toggleCategory: (item: SuggestedCategory) => void;
  readonly toggleSub: (item: SuggestedCategory, subId: CategoryId) => void;
  readonly addLabel: string;
  readonly addOff: boolean;
  readonly add: () => void;
  /** True once an Add has saved on this page. */
  readonly added: boolean;
}

/** The Subcategories the page offers under one Category. */
export function offeredSubs(item: SuggestedCategory) {
  if (item.status === 'new') return item.subs;
  return item.status === 'partly' ? item.missingSubs : [];
}

export function toggleCategory(ticks: SuggestedTicks, item: SuggestedCategory): SuggestedTicks {
  const next = new Set(ticks);
  const ids = [item.category.id, ...offeredSubs(item).map((sub) => sub.id)];
  const ticked = ticks.has(item.category.id);
  for (const id of ids) {
    if (ticked) next.delete(id);
    else next.add(id);
  }
  return next;
}

/** A Subcategory of a new Category never stands ticked without its Category. */
export function toggleSub(
  ticks: SuggestedTicks,
  item: SuggestedCategory,
  subId: CategoryId,
): SuggestedTicks {
  const next = new Set(ticks);
  if (next.delete(subId)) return next;
  next.add(subId);
  if (item.status === 'new') next.add(item.category.id);
  return next;
}

/** The ticks the page still offers: what the button counts and the write gets. */
export function pickedFrom(items: readonly SuggestedCategory[], ticks: SuggestedTicks) {
  const categoryIds = items
    .filter((item) => item.status === 'new' && ticks.has(item.category.id))
    .map((item) => item.category.id);
  const subcategoryIds = items
    .filter((item) => item.status !== 'new' || ticks.has(item.category.id))
    .flatMap((item) =>
      offeredSubs(item)
        .map((sub) => sub.id)
        .filter((id) => ticks.has(id)),
    );
  return { categoryIds, subcategoryIds };
}

const kindOf = (item: SuggestedCategory): CategoryKind =>
  item.status === 'partly' ? item.existing.kind : item.category.kind;

export function byKind(items: readonly SuggestedCategory[]) {
  return {
    expense: items.filter((item) => kindOf(item) === 'expense'),
    income: items.filter((item) => kindOf(item) === 'income'),
  };
}

export const hasNothingToTick = (items: readonly SuggestedCategory[]) =>
  !items.some((item) => item.status === 'new' || item.status === 'partly');
