import type { Account } from '../accounts/account';
import type { Budget } from '../budgets/budget';
import type { Category } from '../categories/category';
import type { Goal } from '../goals/goal';
import type { Loan } from '../loans/loan';
import type { CurrencyCode } from '../money/currency-code';
import type { EntryFilter } from './entry-filter';

/** The ids that name a loaded record; with no list yet every id stays. */
function known<T extends string>(ids: readonly T[], list: readonly { id: T }[] | undefined): T[] {
  if (list === undefined) return [...ids];
  const names = new Set(list.map((record) => record.id));
  return ids.filter((id) => names.has(id));
}

/**
 * Drops Account, Category, Subcategory, Budget, Goal and Loan ids in the filter that name no
 * loaded record (ADR 0018: unknown values are not set), so chips and "More filters (n)" never
 * count a choice that cannot match. Without the first three lists the filter is returned as it
 * is; a Goal or Loan list not given yet leaves its ids alone.
 */
export function cleanFilter(
  filter: EntryFilter,
  accounts: readonly Account[] | undefined,
  categories: readonly Category[] | undefined,
  budgets: readonly Budget[] | undefined,
  goals?: readonly Goal[],
  loans?: readonly Loan[],
): EntryFilter {
  if (accounts === undefined || categories === undefined || budgets === undefined) return filter;
  const mains = categories.filter((c) => c.parentId === null);
  const subs = categories.filter((c) => c.parentId !== null);
  const clean = {
    accountIds: known(filter.accountIds, accounts),
    categoryIds: known(filter.categoryIds, mains),
    subcategoryIds: known(filter.subcategoryIds, subs),
    budgetIds: known(filter.budgetIds, budgets),
    goalIds: known(filter.goalIds, goals),
    loanIds: known(filter.loanIds, loans),
  };
  const same = (Object.keys(clean) as (keyof typeof clean)[]).every(
    (key) => clean[key].length === filter[key].length,
  );
  return same ? filter : { ...filter, ...clean };
}

/** The distinct currencies of the Accounts, A to Z: the Filters panel's currency choices. */
export function currenciesOfAccounts(accounts: readonly Account[]): CurrencyCode[] {
  return [...new Set<CurrencyCode>(accounts.map((a) => a.currency))].sort();
}
