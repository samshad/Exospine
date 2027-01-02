import {
  countedLabel,
  type Account,
  type AccountId,
  bySortOrder,
  type Budget,
  type Category,
  type CategoryId,
  type CategoryKind,
  type CurrencyCode,
  mainCategoryChoices,
  subcategoryChoices,
} from '@/domain';
import { sameMembers } from '@/shared/lib/list-sets';

import type { CategoryGroup } from './long-category-list';

/** Which Categories count: every one, only the picked ones, or every one but the picked ones. */
export type ScopeMode = 'all' | 'only' | 'except';

export const SCOPE_MODES: readonly { value: ScopeMode; label: string }[] = [
  { value: 'all', label: 'All' },
  { value: 'only', label: 'Only selected' },
  { value: 'except', label: 'All except' },
];

export const NOTHING_PICKED_TEXT = 'Nothing picked yet: every category counts.';
export const CURRENCY_NOTE_TEXT = 'Category Limits keep their amounts in the new currency.';
export const LOAN_NOTE_TEXT = 'Loan payments marked Count as Spending always count.';
export const TRACKING_LOCK_TEXT = "Tracking mode can't change after the budget is made.";
export const USING_DEFAULTS_TEXT = 'Using defaults';

export const allAccountsText = (currency: string) => `All ${currency} accounts`;
export const sideSwitchTitle = (to: CategoryKind) =>
  `Switch to ${to === 'income' ? 'an Income' : 'an Expense'} budget?`;
export const sideSwitchText = (limits: number) =>
  `This budget has ${countedLabel(limits, { singular: 'Category Limit', plural: 'Category Limits' })} for the other Side. Review them after saving.`;

type Scoped = Pick<Budget, 'includedCategoryIds' | 'excludedCategoryIds'>;

export function scopeModeOf(budget: Scoped): ScopeMode {
  if (budget.includedCategoryIds.length > 0) return 'only';
  return budget.excludedCategoryIds.length > 0 ? 'except' : 'all';
}

/** The Category lists a Budget stores for what the editor shows: the picks go to one list only. */
export function scopeLists(mode: ScopeMode, ids: readonly CategoryId[]): Scoped {
  return {
    includedCategoryIds: mode === 'only' ? ids : [],
    excludedCategoryIds: mode === 'except' ? ids : [],
  };
}

/** What the editor holds as picked: the one non-empty list of a Budget. */
export function pickedCategories(budget: Scoped): readonly CategoryId[] {
  return budget.includedCategoryIds.length > 0
    ? budget.includedCategoryIds
    : budget.excludedCategoryIds;
}

export interface CategoryRow {
  readonly category: Category;
  readonly depth: 0 | 1;
}

/**
 * The Categories of one Side to pick from: each main Category with its Subcategories under it.
 * An archived one shows only while picked.
 */
export function categoryRows(
  categories: readonly Category[],
  side: CategoryKind,
  picked: readonly CategoryId[],
): CategoryRow[] {
  const byId = <T extends Category>(lists: readonly (readonly T[])[]) =>
    [...new Map(lists.flat().map((category) => [category.id, category])).values()].toSorted(
      bySortOrder,
    );
  const keys: (CategoryId | null)[] = [null, ...picked];
  const mains = byId(keys.map((id) => mainCategoryChoices(categories, side, id)));
  return mains.flatMap((main) => [
    { category: main, depth: 0 as const },
    ...byId(keys.map((id) => subcategoryChoices(categories, main.id, id))).map((category) => ({
      category,
      depth: 1 as const,
    })),
  ]);
}

/** The rows as groups: each main Category with the Subcategories that follow it. */
export function categoryGroups(rows: readonly CategoryRow[]): CategoryGroup<Category>[] {
  const groups: { main: Category; subs: Category[] }[] = [];
  for (const { category, depth } of rows) {
    if (depth === 0) groups.push({ main: category, subs: [] });
    else groups.at(-1)?.subs.push(category);
  }
  return groups;
}

/** Open Accounts of the currency, and a closed one only while it is chosen. */
export function accountChoices(
  accounts: readonly Account[],
  currency: string,
  chosen: readonly AccountId[],
): Account[] {
  return accounts.filter(
    (account) =>
      account.currency === currency && (!account.isClosed || chosen.includes(account.id)),
  );
}

/** The chosen ids whose item passes the test (what a currency or Side change keeps). */
function keepChosen<Id extends string, T extends { id: Id }>(
  items: readonly T[],
  chosen: readonly Id[],
  keep: (item: T) => boolean,
): Id[] {
  return chosen.filter((id) => items.some((item) => item.id === id && keep(item)));
}

/** The three "Entries that count" switches, written once for the form and the More options line. */
export type CountOptions = Pick<
  Budget,
  'countGoalDeposits' | 'countLoanEntries' | 'countBalanceCorrections'
>;

export interface MoreOptionsState extends CountOptions {
  readonly kind: Budget['kind'];
  readonly colour: number | null;
  readonly isPinned: boolean;
}

/** The folded "More options" line: "Using defaults", or each setting that is not the default. */
export function moreOptionsSummary(state: MoreOptionsState): string {
  const parts = [
    state.kind === 'manual' ? 'Manual budget' : null,
    state.colour === null ? null : 'Custom color',
    state.isPinned ? null : 'Not on Overview',
    state.countGoalDeposits ? 'Goal contributions and purchases included' : null,
    state.countLoanEntries ? 'Loan entries included' : null,
    state.countBalanceCorrections ? 'Balance corrections included' : null,
  ].filter((part) => part !== null);
  return parts.length === 0 ? USING_DEFAULTS_TEXT : parts.join(', ');
}

/** The two stored Category lists of a Budget. */
export type CategoryLists = Scoped;

/** True when a patch changes which Categories are picked, or the mode they are picked under. */
export function changesPicks(
  current: { readonly scopeMode: ScopeMode; readonly categoryIds: readonly CategoryId[] },
  patch: Partial<{ scopeMode: ScopeMode; categoryIds: readonly CategoryId[] }>,
): boolean {
  return (
    (patch.scopeMode !== undefined && patch.scopeMode !== current.scopeMode) ||
    (patch.categoryIds !== undefined && !sameMembers(patch.categoryIds, current.categoryIds))
  );
}

interface Picks {
  readonly currency: CurrencyCode;
  readonly side: CategoryKind;
  readonly accountIds: readonly AccountId[];
  readonly categoryIds: readonly CategoryId[];
}

/**
 * What else changes with a patch: a currency change drops the chosen Accounts in other currencies,
 * and a Side change drops the chosen Categories of the other Side.
 */
export function followUps(
  current: Picks,
  patch: Partial<Picks>,
  lookups: { accounts: readonly Account[]; categories: readonly Category[] },
): Partial<Picks> {
  const extra: { accountIds?: readonly AccountId[]; categoryIds?: readonly CategoryId[] } = {};
  const currency = patch.currency ?? current.currency;
  const side = patch.side ?? current.side;
  if (patch.currency !== undefined) {
    extra.accountIds = keepChosen(
      lookups.accounts,
      patch.accountIds ?? current.accountIds,
      (account) => account.currency === currency,
    );
  }
  if (patch.side !== undefined) {
    extra.categoryIds = keepChosen(
      lookups.categories,
      patch.categoryIds ?? current.categoryIds,
      (category) => category.kind === side,
    );
  }
  return extra;
}
