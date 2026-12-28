import type { CivilDate } from '../dates/civil-date';
import { compareCivilDates } from '../dates/civil-date';
import type { Entry } from '../entries/entry';
import { MAX_MINOR_UNITS, type MinorUnits } from '../money/money';
import { clampedMinorUnits, isTooLarge, TOO_LARGE, type TotalAmount } from '../money/total-amount';
import {
  isWaitingInstallment,
  removeAllInstallments,
  shiftLastInstallment,
  type InstallmentChange,
  type WaitingInstallment,
} from './installment-changes';
import { paymentCap } from './loan-fit';
import { extraEdited, type LoanMoney, loanPartOf } from './loan-part';

/** A loan row's date before the Loan's Start date (non-spec text 36): said under the date or the Loan picker. */
export const BEFORE_LOAN_START_TEXT = "Pick a date on or after the loan's start date.";

/** What a locked Loan row says (story 101, plan §6). */
export const LOAN_PAGE_TEXT = 'Change this on the Loan page.';

/**
 * Why a Loan row's edit (or restore from Recently Deleted, `stored` null) is refused (stories 100
 * to 102, 02 §4.8.11, plan §10 item 11). `above-limit` and `below-limit` carry the limit the
 * limit messages of 03 §2.3.2 print.
 */
export type LoanRowRefusal =
  | { readonly reason: 'locked' }
  | { readonly reason: 'kind-changed' }
  | { readonly reason: 'amount-invalid' }
  | { readonly reason: 'before-start' }
  | { readonly reason: 'archived' }
  | { readonly reason: 'settled' }
  | { readonly reason: 'above-limit'; readonly limit: number }
  | { readonly reason: 'below-limit'; readonly limit: number };

export interface LoanRowEditContext {
  /** The Loan's first Principal row, which is locked. */
  readonly startRowId: string | null;
  /** The Start date: the first Principal row's date. */
  readonly startDate: CivilDate;
  /** Remaining before the edit (or before the restore). */
  readonly remaining: TotalAmount;
  readonly isArchived: boolean;
}

/** A loan row dated before the Loan's Start date (02 §4.8.11): the one date rule of every Loan row. */
export const beforeLoanStart = (
  date: CivilDate,
  startDate: CivilDate | null | undefined,
): boolean =>
  startDate !== null && startDate !== undefined && compareCivilDates(date, startDate) < 0;

/** A payment or forgiveness row (a waiting Installment too) is not restored onto a settled Loan. */
const restoreOntoSettled = (stored: Entry | null, next: Entry, remaining: TotalAmount): boolean =>
  stored === null && next.kind !== 'loan-principal' && remaining === 0;

function amountRefusal(
  stored: Entry | null,
  next: Entry,
  ctx: LoanRowEditContext,
): LoanRowRefusal | null {
  const { remaining } = ctx;
  if (isTooLarge(remaining)) return null;
  if (next.kind === 'loan-principal') {
    // Started rises or falls with the row; Remaining may not go below zero.
    const floor = stored === null ? 0 : stored.amount - remaining;
    return next.amount < floor ? { reason: 'below-limit', limit: floor } : null;
  }
  const posted = stored?.status === 'posted';
  const cap = paymentCap(remaining, posted ? clampedMinorUnits(BigInt(loanPartOf(stored))) : 0);
  const taken = next.kind === 'loan-payment' ? loanPartOf(next) : next.amount;
  return !isTooLarge(cap) && taken > cap ? { reason: 'above-limit', limit: cap } : null;
}

/**
 * The limits on editing a Loan row, or restoring one (`stored` null), null when allowed:
 * the kind never changes (no way back to Standard); the first Principal row and waiting
 * Installments are locked; a restore onto an archived Loan is refused; the amount is above zero
 * and keeps Remaining at or above zero (a restore that would push Paid above Started is refused);
 * the date is not before the Start date.
 */
export function checkLoanRowEdit(
  stored: Entry | null,
  next: Entry,
  ctx: LoanRowEditContext,
): LoanRowRefusal | null {
  if (stored !== null && stored.kind !== next.kind) return { reason: 'kind-changed' };
  if (stored !== null && (stored.id === ctx.startRowId || isWaitingInstallment(stored))) {
    return { reason: 'locked' };
  }
  if (stored === null && ctx.isArchived) return { reason: 'archived' };
  if (!Number.isInteger(next.amount) || next.amount < 1 || next.amount > MAX_MINOR_UNITS) {
    return { reason: 'amount-invalid' };
  }
  if (beforeLoanStart(next.occurredOn, ctx.startDate)) return { reason: 'before-start' };
  if (restoreOntoSettled(stored, next, ctx.remaining)) return { reason: 'settled' };
  return isWaitingInstallment(next) ? null : amountRefusal(stored, next, ctx);
}

/** What is left after a payment or forgiveness row changes from `stored` (null: restored) to `next`. */
export function remainingAfterRowEdit(
  remaining: TotalAmount,
  stored: LoanMoney | null,
  next: LoanMoney,
): TotalAmount {
  return isTooLarge(remaining)
    ? TOO_LARGE
    : Math.max(0, remaining + (stored === null ? 0 : loanPartOf(stored)) - loanPartOf(next));
}

/**
 * What the waiting Installments do after a payment or forgiveness row is saved (story 101, plan
 * §10 item 10): the Loan part difference moves onto the last waiting Installment, trimming when the
 * row grew; a Loan left with nothing remaining loses them all. A borrow or lend more row leaves
 * them alone. `remaining` is before the edit; `stored` is null for a row restored from Recently Deleted.
 */
export function planRowEditFollow(input: {
  stored: LoanMoney | null;
  next: LoanMoney & Pick<Entry, 'kind'>;
  waiting: readonly WaitingInstallment[];
  remaining: TotalAmount;
  /** The Loan's amount paid each time. */
  payEach: MinorUnits | null;
}): InstallmentChange[] {
  const { stored, next, waiting, payEach } = input;
  if (next.kind !== 'loan-payment' && next.kind !== 'loan-forgiveness') return [];
  if (remainingAfterRowEdit(input.remaining, stored, next) === 0)
    return removeAllInstallments(waiting);
  return shiftLastInstallment(waiting, {
    delta: (stored === null ? 0 : loanPartOf(stored)) - loanPartOf(next),
    extra: extraEdited(stored, next, payEach),
    payEach,
  });
}
