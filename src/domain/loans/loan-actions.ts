import type { Account, AccountId } from '../accounts/account';
import type { CategoryId } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import type { CategoryKind, Direction } from '../entries/entry-facts';
import type { Entry } from '../entries/entry';
import { kindOfDirection } from '../entries/refund';
import { MAX_MINOR_UNITS } from '../money/money';
import {
  addTotalAmounts,
  clampedMinorUnits,
  isTooLarge,
  type TotalAmount,
} from '../money/total-amount';
import { err, ok, type Result } from '../result';
import type { PaymentRefusal } from './pay-plan';
import {
  splitInstallments,
  type Installment,
  type SplitInput,
  type SplitProblem,
} from './installment-split';
import type { Loan } from './loan';
import { paymentAccountRefused } from './loan-account';
import { isSettled } from './loan-amounts';
import { beforeLoanStart } from './loan-edit-rules';
import { paymentDirection } from './loan-fit';
import {
  removeAllInstallments,
  type InstallmentChange,
  type WaitingInstallment,
} from './installment-changes';

/** A Loan row to write, before its id, stamps and other defaults: only what the Loan rules decide. */
export type LoanRowDraft = Pick<
  Entry,
  | 'kind'
  | 'direction'
  | 'amount'
  | 'loanInterestAmount'
  | 'currency'
  | 'occurredOn'
  | 'title'
  | 'accountId'
  | 'categoryId'
  | 'bookId'
>;

/** The row titles of plan §10 item 14: the Loan's name, "Payment: <name>", "Forgiven: <name>". */
export function loanRowTitle(kind: LoanRowDraft['kind'], name: string): string {
  if (kind === 'loan-payment') return `Payment: ${name}`;
  return kind === 'loan-forgiveness' ? `Forgiven: ${name}` : name;
}

/** The side money went when the Loan started: Lent is Outflow, Borrowed is Inflow (02 §4.8.4). */
export function principalDirection(loan: Pick<Loan, 'direction'>): Direction {
  return paymentDirection(loan) === 'inflow' ? 'outflow' : 'inflow';
}

/**
 * The Category kind a Loan's counted row takes: a payment follows its side (Lent: Income,
 * Borrowed: Expense), a forgiveness the Principal side (Lent: Expense, Borrowed: Income).
 */
export function loanCategoryKind(
  loan: Pick<Loan, 'direction'>,
  row: 'payment' | 'forgiveness',
): CategoryKind {
  return kindOfDirection(row === 'payment' ? paymentDirection(loan) : principalDirection(loan));
}

/** A Loan row: the Loan's currency and Book, its row title, the given side, amount, date and links. */
export function loanRowDraft(
  loan: Loan,
  row: {
    kind: LoanRowDraft['kind'];
    direction: Direction;
    amount: LoanRowDraft['amount'];
    date: CivilDate;
    accountId: AccountId | null;
    categoryId: CategoryId | null;
  },
): LoanRowDraft {
  return {
    kind: row.kind,
    direction: row.direction,
    amount: row.amount,
    loanInterestAmount: null,
    currency: loan.currency,
    occurredOn: row.date,
    title: loanRowTitle(row.kind, loan.name),
    accountId: row.accountId,
    categoryId: row.categoryId,
    bookId: loan.bookId,
  };
}

/** `not-flexible`: only Flexible Loans take more (story 85). `too-large`: Started would pass the limit. */
export type MoreRefusal =
  'archived' | 'not-flexible' | 'amount' | 'too-large' | 'account' | 'before-start';

/** Borrow or lend more (02 §4.8.8, story 85): one more Principal row; Started rises by its amount. */
export function planMore(input: {
  loan: Loan;
  started: TotalAmount;
  amount: number;
  date: CivilDate;
  accountId: AccountId | null;
  /** The Accounts to check the chosen one against; when absent, it is not checked. */
  accounts?: readonly Account[];
  /** The Loan's Start date; when absent, the date is not checked against it. */
  startDate?: CivilDate | null;
}): Result<LoanRowDraft, MoreRefusal> {
  const { loan, amount, accountId, accounts } = input;
  if (loan.isArchived) return err('archived');
  if (loan.planKind !== 'flexible') return err('not-flexible');
  if (!Number.isInteger(amount) || amount < 1 || amount > MAX_MINOR_UNITS) return err('amount');
  if (beforeLoanStart(input.date, input.startDate)) return err('before-start');
  if (isTooLarge(addTotalAmounts(input.started, amount))) return err('too-large');
  if (paymentAccountRefused(loan, accountId, accounts)) return err('account');
  return ok(
    loanRowDraft(loan, {
      kind: 'loan-principal',
      direction: principalDirection(loan),
      amount: clampedMinorUnits(BigInt(amount)),
      date: input.date,
      accountId: input.accountId,
      categoryId: null,
    }),
  );
}

/** `left-changed`: what is left is not the amount the person agreed to forgive. */
export type ForgiveRefusal =
  'archived' | 'settled' | 'too-large' | 'left-changed' | 'category-gone';

/**
 * Every reason a Loan action (Pay, More, Forgive, Respread) refuses with. `gone`: the Loan was
 * deleted. `not-installments`: only an Installments Loan respreads. `already-respread`: the
 * waiting Installments are already what the Respread would make.
 */
export type LoanActionRefusal =
  | 'gone'
  | 'not-installments'
  | 'already-respread'
  | PaymentRefusal
  | MoreRefusal
  | ForgiveRefusal
  | SplitProblem;

export interface ForgivePlan {
  /** The one no-account Forgiveness row, for everything left. */
  readonly row: LoanRowDraft;
  /** Every waiting Installment goes. */
  readonly changes: readonly InstallmentChange[];
}

/**
 * Forgive what is left (02 §4.8.8, stories 86, 87): one no-account Forgiveness row for Remaining
 * on the Principal side, which settles the Loan, and every waiting Installment removed.
 * `categoryId` is the counted Category (Q3); null does not count it. `left` is what the person saw
 * was left: another amount is never forgiven, nor one counted in a Category that is gone.
 */
export function planForgive(input: {
  loan: Loan;
  remaining: TotalAmount;
  left: TotalAmount;
  date: CivilDate;
  categoryId: CategoryId | null;
  /** The chosen Category was merged or deleted. */
  categoryGone: boolean;
  waiting: readonly WaitingInstallment[];
}): Result<ForgivePlan, ForgiveRefusal> {
  const { loan, remaining } = input;
  if (loan.isArchived) return err('archived');
  if (isSettled(remaining)) return err('settled');
  if (isTooLarge(remaining)) return err('too-large');
  if (remaining !== input.left) return err('left-changed');
  if (input.categoryGone) return err('category-gone');
  return ok({
    row: loanRowDraft(loan, {
      kind: 'loan-forgiveness',
      direction: principalDirection(loan),
      amount: clampedMinorUnits(BigInt(remaining)),
      date: input.date,
      accountId: null,
      categoryId: input.categoryId,
    }),
    changes: removeAllInstallments(input.waiting),
  });
}

export interface RespreadPlan {
  /** Every old waiting Installment goes. */
  readonly changes: readonly InstallmentChange[];
  /** The new even set over what is left. */
  readonly created: readonly Installment[];
}

/**
 * Respread (02 §4.8.10, story 90): the waiting Installments are replaced by a new even set over
 * what is left (`input.remaining`), the split of `splitInstallments`.
 */
export function planRespread(
  input: SplitInput & { waiting: readonly WaitingInstallment[] },
): Result<RespreadPlan, SplitProblem> {
  const split = splitInstallments(input);
  if (!split.ok) return split;
  return ok({ changes: removeAllInstallments(input.waiting), created: split.value });
}
