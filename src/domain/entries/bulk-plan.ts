import type { Account } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import type { Category } from '../categories/category';
import type { CurrencyCode } from '../money/currency-code';
import { toCountableEntry, type Entry } from './entry';
import { canCopyOff } from './entry-copy';
import type { CategoryKind } from './entry-facts';
import { isLoanKind } from './entry-facts';
import { kindOf } from './countable-entries';
import { isRefund } from './refund';
import { transferUnits } from './transfer-units';

export const BULK_ACTIONS = ['delete', 'category', 'account', 'book', 'copy'] as const;
export type BulkAction = (typeof BULK_ACTIONS)[number];

/** Why a selected row is left out; each has its own skip line (plan C §7). */
export type BulkSkipReason =
  'closed' | 'transfer' | 'balance-correction' | 'tax-payment' | 'not-closed' | 'not-paid' | 'loan';

/**
 * A write-time skip reason: a plan's, `excluded-cap` (Remove from this budget: the Entry is at the
 * Excluded Budgets cap, ADR 0019) or `changed` (D17: the row's stamp moved since the dialog read
 * it, or it is gone).
 */
export type BulkWriteSkipReason = BulkSkipReason | 'excluded-cap' | 'changed';

export interface BulkWriteSkip {
  readonly reason: BulkWriteSkipReason;
  readonly count: number;
}

export interface BulkSkip {
  readonly reason: BulkSkipReason;
  readonly count: number;
}

export interface BulkPlan {
  /** Rows the action writes; both halves of a Transfer stay together. */
  readonly eligible: readonly Entry[];
  /** Reasons with a non-zero count; a Transfer counts once. */
  readonly skipped: readonly BulkSkip[];
  /** Eligible rows that would become Refunds of the picked Kind (Category only). */
  readonly refunds: number;
  /** Distinct currencies of the eligible rows, in order of first appearance. */
  readonly currencies: readonly CurrencyCode[];
}

export interface BulkContext {
  readonly accounts: readonly Account[];
  readonly categories: readonly Category[];
  /** The Kind picked in the Category dialog; null for every other action. */
  readonly pickedKind: CategoryKind | null;
}

const PLAN_SKIP_ORDER: readonly BulkSkipReason[] = [
  'closed',
  'transfer',
  'balance-correction',
  'tax-payment',
  'not-closed',
  'not-paid',
  'loan',
];

/** The order skip lines are shown in: a plan's skips, then the write-time ones. */
export const BULK_SKIP_ORDER: readonly BulkWriteSkipReason[] = [
  ...PLAN_SKIP_ORDER,
  'excluded-cap',
  'changed',
];

function skipReason(action: BulkAction, unit: readonly Entry[], accounts: readonly Account[]) {
  const first = unit[0];
  if (first === undefined) return null;
  // Loan rows change only through the Loan rules (plan §3 rule 13); Delete still takes the Posted
  // ones, but a waiting Installment is changed on the Loan only (02 §4.8.11).
  if (isLoanKind(first.kind) && (action !== 'delete' || first.status === 'scheduled')) {
    return 'loan';
  }
  const isClosed = unit.some((e) => isOnClosedAccount(e, accounts));
  if (action === 'copy') {
    if (first.kind === 'transfer') return 'transfer';
    if (first.kind === 'balance-correction') return 'balance-correction';
    if (first.kind === 'tax-settlement') return 'tax-payment';
    if (!isClosed) return 'not-closed';
    return canCopyOff(first) ? null : 'not-paid';
  }
  if (isClosed) return 'closed';
  if (first.kind === 'transfer' && action !== 'delete') return 'transfer';
  if (first.kind === 'balance-correction' && (action === 'category' || action === 'account')) {
    return 'balance-correction';
  }
  // It takes no Category (#706); Account, Book and Delete reach it.
  if (first.kind === 'tax-settlement' && action === 'category') return 'tax-payment';
  return null;
}

/** Splits a selection into the rows an action writes and the rows it skips, with counts (ADR 0019, D3). */
export function planBulk(action: BulkAction, rows: readonly Entry[], ctx: BulkContext): BulkPlan {
  const currentKind = kindOf(ctx.categories);
  const eligible: Entry[] = [];
  const counts = new Map<BulkSkipReason, number>();
  for (const unit of transferUnits(rows)) {
    const reason = skipReason(action, unit, ctx.accounts);
    if (reason === null) eligible.push(...unit);
    else counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const picked = ctx.pickedKind;
  const refunds =
    action !== 'category' || picked === null
      ? 0
      : eligible.filter((row) => {
          return currentKind(row) !== picked && isRefund(toCountableEntry(row, picked));
        }).length;
  return {
    eligible,
    skipped: PLAN_SKIP_ORDER.flatMap((reason) => {
      const count = counts.get(reason) ?? 0;
      return count > 0 ? [{ reason, count }] : [];
    }),
    refunds,
    currencies: [...new Set(eligible.map((row) => row.currency))],
  };
}
