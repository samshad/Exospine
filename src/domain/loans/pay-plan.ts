import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { Account, AccountId } from '../accounts/account';
import type { CategoryId } from '../categories/category';
import type { EntryId } from '../entries/entry';
import { MAX_MINOR_UNITS } from '../money/money';
import { clampedMinorUnits, isTooLarge, type TotalAmount } from '../money/total-amount';
import { err, ok, type Result } from '../result';
import type { Loan } from './loan';
import { paymentAccountRefused, paymentCategoryFor } from './loan-account';
import { isSettled } from './loan-amounts';
import { beforeLoanStart } from './loan-edit-rules';
import { loanRowDraft, type LoanRowDraft } from './loan-actions';
import { paymentDirection } from './loan-fit';
import { extraPaid, loanPartOf, moneyOf } from './loan-part';
import {
  removeAllInstallments,
  shiftLastInstallment,
  type InstallmentChange,
  type WaitingInstallment,
} from './installment-changes';

/** The text a payment on a settled Loan is refused with (story 83, plan §6). */
export const LOAN_SETTLED_TEXT = 'This loan is already settled.';

/**
 * `settled`: nothing is left. `archived`: restore first. `amount`: not a whole amount above zero.
 * `future-date`: the paid date is after `today` (02 §4.8.7; the add-more dialog has no such rule).
 * `too-large`: Remaining is too large to count. `above-remaining`: more than is left (story 83).
 * `category-required`: a No-account Loan has no counted Category to give its payment.
 * `account`: the chosen Account is unknown, closed or in another currency.
 * `interest`: not whole, below zero, above the amount, or on a No-account Loan.
 * `interest-category-required`: interest with no Category to give it.
 * `before-start`: the paid date is before the Loan's Start date (02 §4.8.11).
 */
export type PaymentRefusal =
  | 'settled'
  | 'archived'
  | 'amount'
  | 'interest'
  | 'future-date'
  | 'too-large'
  | 'above-remaining'
  | 'category-required'
  | 'interest-category-required'
  | 'account'
  | 'before-start';

/**
 * Every reason a Loan write can be refused with: `'gone'` (the Loan is not there), a payment
 * refusal, or `'not-recorded'`: the Loan has another currency or side than the row, or kept changing.
 */
export type LoanWriteRefusal = 'gone' | 'not-recorded' | PaymentRefusal;

export const LOAN_WRITE_REFUSALS: Readonly<Record<LoanWriteRefusal, true>> = {
  gone: true,
  'not-recorded': true,
  settled: true,
  archived: true,
  amount: true,
  interest: true,
  'future-date': true,
  'too-large': true,
  'above-remaining': true,
  'category-required': true,
  'interest-category-required': true,
  account: true,
  'before-start': true,
};

/** True for a reason a `LoanWriteRefused` carries; anything else is not a Loan refusal. */
export const isLoanWriteRefusal = (reason: unknown): reason is LoanWriteRefusal =>
  typeof reason === 'string' && Object.hasOwn(LOAN_WRITE_REFUSALS, reason);

export interface PaymentInput {
  readonly loan: Loan;
  readonly remaining: TotalAmount;
  readonly amount: number;
  /** The interest and fees inside the amount; left out or zero: none. */
  readonly interest?: number | undefined;
  /** The interest Category chosen with this payment; the Loan's own wins. */
  readonly interestCategoryId?: CategoryId | null | undefined;
  readonly date: CivilDate;
  /** The device's today: the paid date may not be after it. */
  readonly today: CivilDate;
  /** Null: No account. */
  readonly accountId: AccountId | null;
  /** The Accounts to check the chosen one against; when absent, it is not checked. */
  readonly accounts?: readonly Account[];
  /** The waiting Installments of the Loan. */
  readonly waiting: readonly WaitingInstallment[];
  /** The Installment this pays (see `installmentPaid`); null or absent: planned as paying none. */
  readonly paying?: EntryId | null;
  /** The Loan's Start date (its first Principal row); when absent, the date is not checked against it. */
  readonly startDate?: CivilDate | null;
}

export interface PaymentPlan {
  /** The payment row to write. */
  readonly row: LoanRowDraft;
  /** The payment takes everything left; every waiting Installment goes. */
  readonly settles: boolean;
  readonly remainingAfter: number;
  /** What happens to the other waiting Installments; the paid one is the caller's. */
  readonly changes: readonly InstallmentChange[];
}

/**
 * The Installment a payment pays: the named one while it waits, else the soonest waiting one (of
 * equal dates, the first in the list); null when none waits.
 */
export function installmentPaid(
  waiting: readonly Pick<WaitingInstallment, 'id' | 'dueOn'>[],
  named?: EntryId | null,
): EntryId | null {
  const [soonest] = [...waiting].sort((a, b) => compareCivilDates(a.dueOn, b.dueOn));
  return (waiting.find((row) => row.id === named) ?? soonest)?.id ?? null;
}

/** A plan's changes with the paid Installment removed, once. */
export const removingPaid = (
  changes: readonly InstallmentChange[],
  paying: EntryId | null,
): readonly InstallmentChange[] =>
  paying === null ? changes : [...changes, { id: paying, amount: null }];

/**
 * The payment rule (02 §4.8.7, stories 82 to 84): the Loan part is what pays back the Loan. Refuses
 * a settled Loan, an amount that is not above zero, a paid date after today, and more than
 * Remaining. Paying an Installment for less than planned adds the shortfall to the last other
 * waiting Installment (none: it stays owed); paying more, or paying none, trims the last waiting
 * Installments; settling removes them all.
 */
export function planPayment(input: PaymentInput): Result<PaymentPlan, PaymentRefusal> {
  const { loan, remaining, amount, waiting } = input;
  if (loan.isArchived) return err('archived');
  if (isSettled(remaining)) return err('settled');
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_MINOR_UNITS) return err('amount');
  const interest = input.interest ?? 0;
  const misplaced = interest > amount || (interest > 0 && loan.startMode === 'none');
  if (!Number.isInteger(interest) || interest < 0 || misplaced) return err('interest');
  if (compareCivilDates(input.date, input.today) > 0) return err('future-date');
  if (beforeLoanStart(input.date, input.startDate)) return err('before-start');
  if (isTooLarge(remaining)) return err('too-large');
  const money = {
    amount: clampedMinorUnits(BigInt(amount)),
    loanInterestAmount: interest === 0 ? null : clampedMinorUnits(BigInt(interest)),
  };
  const loanPart = loanPartOf(money);
  if (loanPart > remaining) return err('above-remaining');
  const { accountId, accounts } = input;
  if (paymentAccountRefused(loan, accountId, accounts)) return err('account');
  const categoryId = paymentCategoryFor(loan, money.loanInterestAmount, input.interestCategoryId);
  if (loan.startMode === 'none' && categoryId === null) return err('category-required');
  if (interest > 0 && categoryId === null) return err('interest-category-required');
  const paid = waiting.find((row) => row.id === input.paying);
  const others = waiting.filter((row) => row !== paid);
  const planned = paid === undefined ? null : moneyOf(paid);
  const settles = loanPart === remaining;
  return ok({
    row: {
      ...loanRowDraft(loan, {
        kind: 'loan-payment',
        direction: paymentDirection(loan),
        amount: money.amount,
        date: input.date,
        accountId: input.accountId,
        categoryId,
      }),
      loanInterestAmount: money.loanInterestAmount,
    },
    settles,
    remainingAfter: remaining - loanPart,
    changes: settles
      ? removeAllInstallments(others)
      : shiftLastInstallment(others, {
          delta: (planned === null ? 0 : loanPartOf(planned)) - loanPart,
          extra: extraPaid(money, planned),
          payEach: loan.installmentPaymentAmount,
        }),
  });
}
