import type { CategoryId } from '../categories/category';
import type { Entry } from '../entries/entry';
import type { CategoryKind, EntryKind } from '../entries/entry-facts';
import { mayHaveSchedule } from '../entries/entry-kind-rules';
import { countsToward, type CountingPolicy } from '../entries/counting';
import { isRefundOf, kindOfDirection } from '../entries/refund';
import type { Budget } from './budget';

/** Which Entries a Budget counts: paid ones (`realized`) or the ones still waiting (`scheduled`), never both. */
export type BudgetPolicy = Extract<CountingPolicy, 'realized' | 'scheduled'>;

/** The fields of an Entry the Budget rules read, so a form's draft can stand in for one. */
export type BudgetEntry = Pick<
  Entry,
  | 'accountId'
  | 'categoryId'
  | 'subcategoryId'
  | 'kind'
  | 'direction'
  | 'status'
  | 'currency'
  | 'occurredOn'
  | 'bookId'
  | 'loanId'
  | 'goalId'
  | 'manualBudgetId'
  | 'excludedBudgetIds'
>;

/** An Entry and the Kind of its Category (from `kindOf`); null when it has none. */
export interface EntryFacts {
  readonly entry: BudgetEntry;
  readonly categoryKind: CategoryKind | null;
}

export interface BudgetCountOptions {
  /** Count the Entry even when it excludes this Budget, so the exclusion can be undone. */
  readonly ignoreExclusion?: boolean;
}

/** The Side an Entry counts on: its Category's Kind, or its Direction when it has no Category. */
export function sideOfFacts(
  entry: Pick<BudgetEntry, 'direction'>,
  categoryKind: CategoryKind | null,
): CategoryKind {
  return categoryKind ?? kindOfDirection(entry.direction);
}

const hasCategory = (ids: readonly CategoryId[], entry: BudgetEntry): boolean =>
  (entry.categoryId !== null && ids.includes(entry.categoryId)) ||
  (entry.subcategoryId !== null && ids.includes(entry.subcategoryId));

/** A loan payment with a stored Category always counts, the opt-in or not (02 §4.6.1); Principal and Forgiveness follow the opt-in. */
const isCountedLoanPayment = (entry: BudgetEntry): boolean =>
  entry.kind === 'loan-payment' && entry.categoryId !== null;

/**
 * Whether an Entry of this kind can be in any Budget, counted or linked. A Transfer only changes
 * place and a tax payment or refund only settles tax (#706), so neither can.
 */
export const mayBeInBudget = (kind: EntryKind): boolean =>
  kind !== 'transfer' && kind !== 'tax-settlement';

function passesOptIns(budget: Budget, entry: BudgetEntry): boolean {
  if (!mayBeInBudget(entry.kind)) return false;
  if (entry.kind === 'balance-correction' && !budget.countBalanceCorrections) return false;
  if (entry.loanId !== null && !budget.countLoanEntries && !isCountedLoanPayment(entry))
    return false;
  return entry.goalId === null || budget.countGoalDeposits;
}

function passesScope(budget: Budget, entry: BudgetEntry): boolean {
  if (budget.kind === 'manual') return entry.manualBudgetId === budget.id;
  if (hasCategory(budget.excludedCategoryIds, entry)) return false;
  const included = budget.includedCategoryIds;
  if (included.length > 0 && !hasCategory(included, entry)) return false;
  return (
    budget.accountIds.length === 0 ||
    (entry.accountId !== null && budget.accountIds.includes(entry.accountId))
  );
}

/**
 * Whether an Entry counts toward a Budget (02 §4.6.1 to 4.6.3). The date is the caller's job: it
 * picks the period (`periodIndexOf`) the Entry's date falls in.
 */
export function budgetCounts(
  budget: Budget,
  entry: BudgetEntry,
  categoryKind: CategoryKind | null,
  policy: BudgetPolicy,
  options: BudgetCountOptions = {},
): boolean {
  if (entry.currency !== budget.currency || entry.bookId !== budget.bookId) return false;
  if (sideOfFacts(entry, categoryKind) !== budget.side) return false;
  if (!passesOptIns(budget, entry)) return false;
  if (!options.ignoreExclusion && entry.excludedBudgetIds.includes(budget.id)) return false;
  if (!countsToward(entry, policy)) return false;
  if ((policy === 'scheduled') !== (entry.status === 'scheduled')) return false;
  // A waiting row that is never paid (`mayHaveSchedule`) is no cost to come, the opt-in or not.
  if (entry.status === 'scheduled' && !mayHaveSchedule(entry.kind)) return false;
  return passesScope(budget, entry);
}

/** What an Entry adds to a Budget on `side`: its amount, or minus it for a Refund (the count may go below zero). */
export function budgetSignedAmount(
  side: CategoryKind,
  entry: Pick<Entry, 'direction' | 'amount'>,
): number {
  if (entry.amount === 0) return 0;
  return isRefundOf(side, entry.direction, entry.amount) ? 0 - entry.amount : entry.amount;
}
