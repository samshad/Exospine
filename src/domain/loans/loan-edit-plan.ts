import { compareCivilDates, type CivilDate } from '../dates/civil-date';
import type { Entry, RepeatUnit } from '../entries/entry';
import type { MinorUnits } from '../money/money';
import {
  addToSum,
  clampedMinorUnits,
  isTooLarge,
  type RunningSum,
  TOO_LARGE,
  type TotalAmount,
  totalFromBigInt,
} from '../money/total-amount';
import { err, ok, type Result } from '../result';
import type { WaitingInstallment } from './installment-changes';
import { countedPlanOf, editInstallmentCount, planFieldsChanged } from './installment-count';
import {
  installmentDueOn,
  installmentShares,
  planDay,
  splitInstallments,
  type Installment,
  type SplitInput,
} from './installment-split';
import type { Loan } from './loan';
import { isSettled } from './loan-amounts';
import { planRespread, type RespreadPlan } from './loan-actions';

/** The Loan's interval: a missing one reads as every month. */
export function loanInterval(loan: Pick<Loan, 'intervalCount' | 'intervalUnit'>): {
  readonly every: number;
  readonly unit: RepeatUnit;
} {
  return { every: loan.intervalCount ?? 1, unit: loan.intervalUnit ?? 'monthly' };
}

/**
 * What a split of the Loan's plan needs: `remaining` over `count` (the Loan's count by default)
 * from `firstOn`, on the Loan's interval. `not-installments` for a Flexible Loan or a plan with no
 * count or first date; `too-large` when Remaining is too large to count.
 */
export function loanSplitInput(
  loan: Loan,
  remaining: TotalAmount,
  firstOn: CivilDate | null,
  count: number | null = loan.installmentCount,
): Result<SplitInput, 'not-installments' | 'too-large'> {
  if (loan.planKind !== 'installments' || count === null || firstOn === null) {
    return err('not-installments');
  }
  if (isTooLarge(remaining)) return err('too-large');
  const interval = loanInterval(loan);
  return ok({
    remaining: clampedMinorUnits(BigInt(remaining)),
    count,
    firstOn,
    ...interval,
    dayOfMonth: planDay(loan, interval.unit, firstOn),
    payEach: loan.installmentPaymentAmount,
  });
}

/** The soonest due date among the waiting Installments; null for none. */
function soonestDue(waiting: readonly WaitingInstallment[]): CivilDate | null {
  return waiting.reduce<CivilDate | null>(
    (soonest, row) =>
      soonest === null || compareCivilDates(row.dueOn, soonest) < 0 ? row.dueOn : soonest,
    null,
  );
}

/** The count means total payments: what it leaves after the `done` ones made; null for no count. */
const countLeft = (loan: Loan, done: number): number | null =>
  loan.installmentCount === null ? null : loan.installmentCount - done;

/** Where a plan goes on: at the soonest waiting due date; when none waits, at its date after the `done` payments made. */
function nextPlanDate(
  loan: Loan,
  waiting: readonly WaitingInstallment[],
  done: number,
): CivilDate | null {
  const soonest = soonestDue(waiting);
  if (soonest !== null || loan.firstDueDate === null) return soonest;
  const { every, unit } = loanInterval(loan);
  return installmentDueOn(loan.firstDueDate, every, unit, done);
}

/**
 * How many a respread makes: as many as wait now; when none waits, the count less the payments
 * made, and one when that is used up, because something is still left.
 */
function respreadCount(
  loan: Loan,
  waiting: readonly WaitingInstallment[],
  done: number,
): number | null {
  if (waiting.length > 0) return waiting.length;
  const left = countLeft(loan, done);
  return left === null ? null : Math.max(1, left);
}

/** Why a respread is refused (story 90). */
export type RespreadRefusal =
  'archived' | 'not-installments' | 'settled' | 'too-large' | 'amount' | 'count' | 'schedule';

/**
 * Respread (story 90, 02 §4.8.4): the waiting Installments are replaced by an even set over what
 * is left, as many as `respreadCount` says, from `firstOn` (`nextPlanDate` by default), on the
 * Loan's interval. Whether that would change anything is for `respreadChangesNothing`, once the
 * new rows are made.
 */
export function planRespreadFor(
  current: Pick<LoanSums, 'loan' | 'paymentsMade'> & { readonly remaining: TotalAmount },
  waiting: readonly WaitingInstallment[],
  firstOn?: CivilDate,
): Result<RespreadPlan, RespreadRefusal> {
  const { loan, remaining, paymentsMade } = current;
  if (loan.isArchived) return err('archived');
  const start = firstOn ?? nextPlanDate(loan, waiting, paymentsMade);
  const count = respreadCount(loan, waiting, paymentsMade);
  const input = loanSplitInput(loan, remaining, start, count);
  if (!input.ok) return input;
  if (isSettled(remaining)) return err('settled');
  return planRespread({ ...input.value, waiting });
}

/** What a new row never shares with the one it replaces: its id and its two times. */
const OWN_FIELDS: ReadonlySet<string> = new Set<keyof Entry>(['id', 'createdAt', 'updatedAt']);

/** Everything a person can see or set on a row, as text, so that lists compare by content. */
const contentOf = (row: Entry): string =>
  JSON.stringify(
    Object.entries(row)
      .filter(([field]) => !OWN_FIELDS.has(field))
      .sort(([a], [b]) => (a < b ? -1 : 1)),
  );

/**
 * The rows a Respread `made` are the `waiting` ones again, in every field but the id and the two
 * times: writing them would change nothing. Both soonest first.
 */
export const respreadChangesNothing = (
  made: readonly Entry[],
  waiting: readonly Entry[],
): boolean => {
  const now = waiting.map(contentOf);
  return made.length === now.length && made.every((row, i) => contentOf(row) === now[i]);
};

/** The Loan fields its loan rows copy. */
const ROW_FIELDS = ['name', 'direction', 'accountId', 'currency', 'bookId', 'startMode'] as const;

const changed = (before: Loan, after: Loan, fields: readonly (keyof Loan)[]): boolean =>
  fields.some((field) => before[field] !== after[field]);

/** A save changed a field the Loan's rows copy (name, side, Account, currency, Book, start mode). */
export const loanRowsChanged = (before: Loan, after: Loan): boolean =>
  changed(before, after, ROW_FIELDS);

const samePlan = (plan: readonly Installment[], waiting: readonly WaitingInstallment[]): boolean =>
  plan.length === waiting.length &&
  plan.every(
    (row, i) =>
      row.dueOn === waiting.at(i)?.dueOn &&
      row.amount === waiting.at(i)?.amount &&
      row.interest === waiting.at(i)?.interest,
  );

/**
 * Where a save spreads from and how many it makes (`editInstallmentCount`, over `left`). It starts
 * at the soonest waiting due date; when none waits, at the plan's date after the last one made. A
 * plan with no payments made, or a Flexible Loan turned Installments, starts at the new first due
 * date.
 */
function editBasis(
  current: LoanSums,
  next: Loan,
  waiting: readonly WaitingInstallment[],
  left: bigint,
) {
  const { loan: before, paymentsMade: done } = current;
  const count = editInstallmentCount(countedPlanOf(current, waiting.length), next, left);
  if (before.planKind !== 'installments' || done === 0) {
    return { firstOn: next.firstDueDate, count };
  }
  return { firstOn: nextPlanDate(before, waiting, done), count };
}

/** The Loan as stored, with its Started, Paid and Forgiven sums. */
export interface LoanSums {
  readonly loan: Loan;
  readonly started: TotalAmount;
  readonly paid: TotalAmount;
  readonly forgiven: TotalAmount;
  /** The Posted Loan Payment rows on the Loan, Installment-backed or plain. */
  readonly paymentsMade: number;
  /** The interest of the Posted payments; left out reads as none. */
  readonly interestPaid?: TotalAmount;
  /** A Posted or waiting payment has interest; left out reads as none. */
  readonly hasInterest?: boolean;
  /** The Posted loan rows besides the first Principal row (more, payment and forgiveness rows). */
  readonly otherRows: number;
}

/**
 * The sums of a Loan edit: `loan.principal` is the amount of the row that is `first` now, which the
 * form shows and an edit changes. It differs from the stored one when the start row is deleted.
 * As given when the Loan has no Principal row.
 */
export const sumsOfFirstRow = <S extends LoanSums>(
  sums: S,
  first: { readonly amount: MinorUnits } | null,
): S => (first === null ? sums : { ...sums, loan: { ...sums.loan, principal: first.amount } });

/**
 * The lowest the first Principal row's amount can go: Paid plus Forgiven, less what lend or borrow
 * more rows added to Started. It may be below zero; too large when any part is.
 */
export function loanFloor(sums: LoanSums): RunningSum {
  const settled = addToSum(addToSum(0n, sums.paid), sums.forgiven);
  return addToSum(addToSum(settled, sums.started, true), sums.loan.principal);
}

/**
 * What is left after a save: Started with the first Principal row's amount swapped for
 * `nextPrincipal` (lend or borrow more rows stay in Started), less Paid and Forgiven.
 */
export function editedRemaining(sums: LoanSums, nextPrincipal: MinorUnits): TotalAmount {
  const floor = loanFloor(sums);
  if (floor === TOO_LARGE) return TOO_LARGE;
  const left = BigInt(nextPrincipal) - floor;
  return totalFromBigInt(left > 0n ? left : 0n);
}

/** The first Principal row's amount, from and to; null when it stays. */
type AmountChange = { readonly from: MinorUnits; readonly to: MinorUnits } | null;

/** The waiting Installments follow an edit: a plan field or the first Principal row's amount changed. */
const planFollows = (before: Loan, next: Loan, amount: AmountChange): boolean =>
  amount !== null || planFieldsChanged(before, next);

/**
 * The new split of an edited Loan, open or archived, also when it equals what waits: empty when the
 * waiting rows only go, null when there is none to make.
 */
function splitEditedPlan(
  current: LoanSums,
  next: Loan,
  waiting: readonly WaitingInstallment[],
  amount: AmountChange,
): Installment[] | null {
  const before = current.loan;
  if (next.planKind !== 'installments') {
    return before.planKind === 'installments' && waiting.length > 0 ? [] : null;
  }
  // Only the first Principal row changes: lend or borrow more rows stay in Started.
  const remaining = editedRemaining(current, amount === null ? before.principal : amount.to);
  if (isTooLarge(remaining)) return null;
  if (remaining === 0) return waiting.length > 0 ? [] : null;
  const left = BigInt(remaining);
  const basis = editBasis(current, next, waiting, left);
  // Nothing to schedule: a count that is used up, or a restore that cannot fill the one it has.
  const { count } = basis;
  const none =
    count !== null && (count < 1 || (before.isArchived && installmentShares(left, count) === null));
  if (none) return waiting.length > 0 ? [] : null;
  const input = loanSplitInput(next, remaining, basis.firstOn, basis.count);
  const split = input.ok ? splitInstallments(input.value) : null;
  return split?.ok === true ? split.value : null;
}

/**
 * The waiting Installments a save leaves (plan §3 rule 5, 03:807): null to keep them as they are,
 * else the new set that replaces them. They follow when the plan or the first Principal row's
 * amount changed; a Loan turned Flexible loses its plan. Past payments stay as recorded and nothing
 * is back-dated: see `editBasis` for where the new set starts and how many. An archived Loan gets no
 * new set: where an open one would, the rows it still holds go (a Flexible Loan keeps its scheduled
 * payments in the archive), and a restore makes the set from the count of `editedArchivedCount`.
 * Turned from Flexible to Installments they always go, also when they equal the new plan: with the
 * count they would be that plan twice.
 */
export function planLoanEdit(
  current: LoanSums,
  next: Loan,
  waiting: readonly WaitingInstallment[],
  amount: AmountChange,
): Installment[] | null {
  const split = planFollows(current.loan, next, amount)
    ? splitEditedPlan(current, next, waiting, amount)
    : null;
  const plan = split === null || samePlan(split, waiting) ? null : split;
  if (!current.loan.isArchived) return plan;
  const turned = current.loan.planKind === 'flexible' && next.planKind === 'installments';
  return waiting.length > 0 && (turned || plan !== null) ? [] : null;
}

/**
 * The rows that will wait after a save of `next`, as the form shows them and its payment follows.
 * An open Installments Loan: with no plan field and no amount changed, the `waiting` rows, soonest
 * first; else the new split. For an archived Loan it is the plan a restore turns on, shown also
 * when nothing about the plan changed, and null when it equals the rows the Loan holds. Null when
 * nothing waits, cannot split or nothing is left to schedule.
 */
export function editedInstallments(
  current: LoanSums,
  next: Loan,
  waiting: readonly WaitingInstallment[],
): Installment[] | null {
  const { principal, isArchived } = current.loan;
  const amount = next.principal === principal ? null : { from: principal, to: next.principal };
  const open = !isArchived && next.planKind === 'installments';
  if (open && !planFollows(current.loan, next, amount)) {
    const rows = waiting.toSorted((a, b) => compareCivilDates(a.dueOn, b.dueOn));
    return rows.length > 0
      ? rows.map(({ dueOn, amount, interest }) => ({ dueOn, amount, interest }))
      : null;
  }
  const split = splitEditedPlan(current, next, waiting, amount);
  return split === null || (!open && samePlan(split, waiting)) ? null : split;
}

/** The payment a saved Loan carries: as typed when typed by hand, else the plan's first share; none when Flexible. */
export function loanMonthlyPayment(
  loan: Pick<Loan, 'planKind' | 'monthlyPayment' | 'monthlyPaymentIsManual'>,
  plan: readonly Installment[] | null,
): MinorUnits | null {
  if (loan.planKind !== 'installments') return null;
  const typed = loan.monthlyPaymentIsManual ? loan.monthlyPayment : null;
  return typed ?? plan?.[0]?.amount ?? null;
}
