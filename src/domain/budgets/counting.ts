import type { CategoryId } from '../categories/category';
import type { Entry } from '../entries/entry';
import type { CategoryKind, EntryKind } from '../entries/entry-facts';
import { mayHaveSchedule } from '../entries/entry-kind-rules';
import { countsToward, type CountingPolicy } from '../entries/counting';
import { countedAmount } from '../entries/counted-amount';
import { isRefundOf, kindOfDirection } from '../entries/refund';
import { loanPartOf } from '../loans/loan-part';
import type { MinorUnits } from '../money/money';
import { clampedMinorUnits } from '../money/total-amount';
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
  | 'amount'
  | 'loanInterestAmount'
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

/** One of the one or two Entries a Budget reads in an Entry. */
interface BudgetPart extends EntryFacts {
  readonly amount: MinorUnits;
}

/**
 * The parts of an Entry: itself with its counted amount, and for a Loan Payment with interest also
 * the Loan part, which has no Category and so follows "Loan entries".
 */
function budgetParts(entry: BudgetEntry, categoryKind: CategoryKind | null): BudgetPart[] {
  const counted: BudgetPart = { entry, categoryKind, amount: countedAmount(entry) };
  if (entry.loanInterestAmount === null || loanPartOf(entry) <= 0) return [counted];
  const loanPart: BudgetPart = {
    entry: { ...entry, categoryId: null, subcategoryId: null },
    categoryKind: null,
    amount: clampedMinorUnits(BigInt(loanPartOf(entry))),
  };
  return [counted, loanPart];
}

function partCounts(
  budget: Budget,
  entry: BudgetEntry,
  categoryKind: CategoryKind | null,
  policy: BudgetPolicy,
  options: BudgetCountOptions,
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

/**
 * Whether an Entry counts toward a Budget (02 §4.6.1 to 4.6.3): true when any of its parts does.
 * The date is the caller's job: it picks the period (`periodIndexOf`) the Entry's date falls in.
 */
export function budgetCounts(
  budget: Budget,
  entry: BudgetEntry,
  categoryKind: CategoryKind | null,
  policy: BudgetPolicy,
  options: BudgetCountOptions = {},
): boolean {
  return budgetParts(entry, categoryKind).some((part) =>
    partCounts(budget, part.entry, part.categoryKind, policy, options),
  );
}

/** What an Entry adds to a Budget: the signed amounts of its parts that count; 0 with none. */
export function budgetAmount(
  budget: Budget,
  entry: BudgetEntry,
  categoryKind: CategoryKind | null,
  policy: BudgetPolicy,
): number {
  return budgetParts(entry, categoryKind)
    .filter((part) => partCounts(budget, part.entry, part.categoryKind, policy, {}))
    .reduce(
      (sum, part) =>
        sum +
        budgetSignedAmount(budget.side, { direction: part.entry.direction, amount: part.amount }),
      0,
    );
}

/** What an Entry adds to a Budget on `side`: its amount, or minus it for a Refund (the count may go below zero). */
export function budgetSignedAmount(
  side: CategoryKind,
  entry: Pick<Entry, 'direction' | 'amount'>,
): number {
  if (entry.amount === 0) return 0;
  return isRefundOf(side, entry.direction, entry.amount) ? 0 - entry.amount : entry.amount;
}
