import type { Account, AccountId } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import type { Book } from '../books/book';
import type { CivilDate } from '../dates/civil-date';
import type { UtcMillis } from '../dates/instant';
import type { MinorUnits } from '../money/money';
import { type StartTax, startRowTax } from '../tax/financed-start';
import { err, ok, type Result } from '../result';
import type { WaitingInstallment } from './installment-changes';
import { countedPlanOf } from './installment-count';
import { type Loan, type LoanProblem, type StoredPlan, validateLoan } from './loan';
import { editedInstallments, loanFloor, loanMonthlyPayment, type LoanSums } from './loan-edit-plan';

/** What the saved Loan says about its plan, for the checks of an edit. */
export const storedPlanOf = (
  sums: LoanSums,
  startDate: CivilDate | null,
  waiting: number,
  moreOn: CivilDate | null = null,
): StoredPlan => ({
  ...countedPlanOf(sums, waiting),
  firstDueDate: sums.loan.firstDueDate,
  principal: sums.loan.principal,
  plan: sums.loan,
  interestPaid: sums.interestPaid,
  hasInterest: sums.hasInterest,
  startDate,
  moreOn,
});

/** The start fields a saved Loan with money keeps (story 72). */
const START_FIELDS = ['direction', 'startMode', 'accountId', 'currency'] as const;

const changesStart = (wished: Loan, stored: Loan): boolean =>
  START_FIELDS.some((field) => wished[field] !== stored[field]);

/**
 * The start lock (story 72): side, where the money started, Account and currency are fixed once
 * the saved Loan has a payment or any other money besides its first Principal row.
 */
export const loanStartLocked = (has: {
  readonly payments: boolean;
  readonly otherMoney: boolean;
}): boolean => has.payments || has.otherMoney;

/**
 * The amount of a saved Account Loan is fixed while its Account is closed: a new amount rewrites
 * the first Entry there, and a Closed Account is read-only (ADR 0015). Ask it about the Loan as
 * STORED, so that moving the Loan off the Account in the same save does not get past it.
 * Both Accounts count: a close can move the Loan and leave that Entry on the Closed Account.
 */
export const loanAmountLocked = (
  loan: Pick<Loan, 'startMode' | 'accountId'>,
  startRow: Pick<LoanStartRow, 'accountId'> | null,
  accounts: readonly Account[],
): boolean =>
  loan.startMode === 'account' &&
  (isOnClosedAccount(loan, accounts) ||
    isOnClosedAccount({ accountId: startRow?.accountId ?? null }, accounts));

/** The first Principal row's amount and date: a Loan edit writes them with the Loan. */
export interface LoanStartRow {
  readonly id?: string;
  readonly amount: MinorUnits;
  readonly occurredOn: CivilDate;
  /** Its stored tax; left out reads as none. */
  readonly tax?: StartTax;
  /** Where the row is stored, not always the Loan's Account; left out, only that one is asked. */
  readonly accountId?: AccountId | null;
}

/** A saved Loan as one read found it: all that a Loan edit rests on. */
export interface LoanEditRead {
  readonly sums: LoanSums;
  /** Null when the Loan has no Principal row. */
  readonly startRow: LoanStartRow | null;
  /** See `StoredPlan.moreOn`. */
  readonly moreOn?: CivilDate | null;
  readonly waiting: readonly WaitingInstallment[];
  /** The Loan's own times. One that was deleted and put back has a new `createdAt`. */
  readonly createdAt: UtcMillis;
  readonly updatedAt: UtcMillis;
}

/** What the person saved: the Loan the form describes and its Start date. */
export interface LoanEditWish {
  readonly loan: Loan;
  readonly startOn: CivilDate;
  /** The tax of the start row; left out, the stored one is kept (ADR 0056). */
  readonly tax?: StartTax;
  /** The row the form spoke of, null for none; left out, it is not asked. */
  readonly startRowId?: string | null;
}

/** The Accounts and Books, read together with the Loan. */
export interface LoanEditLists {
  readonly accounts: readonly Account[];
  readonly books: readonly Book[];
}

/**
 * Why a Loan edit is not written. `gone`: the Loan is not there. `changed`: it was changed since
 * the edit was first planned, or another row is first than the one the form spoke of.
 * `start-locked`: it has money now and the edit changes its side, start, Account or currency.
 * `account-closed`: the edit changes the amount and `loanAmountLocked` holds.
 * `invalid`: `validateLoan` finds problems on the Loan as it is now.
 */
export type LoanEditRefusal =
  | {
      readonly reason:
        'gone' | 'changed' | 'start-locked' | 'account-closed' | 'tax-exceeds-amount';
    }
  | { readonly reason: 'invalid'; readonly problems: readonly LoanProblem[] };

/**
 * What the Loan's own rules say against `wish`; its Book and Account stay allowed when archived or
 * closed since. `storedStart` is the Start date as saved, null when the Loan has no Principal row;
 * `waiting` is how many Installments the save finds waiting.
 */
export const loanEditProblems = (
  wish: LoanEditWish,
  sums: LoanSums,
  storedStart: CivilDate | null,
  waiting: number,
  lists: LoanEditLists,
  moreOn: CivilDate | null = null,
): LoanProblem[] =>
  validateLoan(wish.loan, {
    startDate: wish.startOn,
    floor: loanFloor(sums),
    termMonths: null,
    accounts: lists.accounts,
    books: lists.books,
    storedAccountId: sums.loan.accountId,
    storedBookId: sums.loan.bookId,
    stored: storedPlanOf(sums, storedStart, waiting, moreOn),
  });

/**
 * The amount the start row has after a save: the new Principal when it changed, else its own,
 * which can differ from the Loan's. The row's tax is taken from this amount.
 */
export const startRowAmount = (
  wished: MinorUnits,
  stored: MinorUnits,
  rowAmount: MinorUnits,
): MinorUnits => (wished !== stored ? wished : rowAmount);

/**
 * The Account the start row has after a save: it follows the Loan's new one, unless it stands on a
 * Closed Account, where it stays (ADR 0015). `accountId` left out: it stands on the stored Loan's.
 */
export const startRowAccount = (
  wished: Pick<Loan, 'accountId'>,
  stored: Pick<Loan, 'accountId'>,
  startRow: Pick<LoanStartRow, 'accountId'>,
  accounts: readonly Account[],
): AccountId | null => {
  const at = startRow.accountId === undefined ? stored.accountId : startRow.accountId;
  const stays =
    isOnClosedAccount({ accountId: at }, accounts) || wished.accountId === stored.accountId;
  return stays ? at : wished.accountId;
};

/** The tax the start row has after this edit. */
const taxAfter = (
  wish: LoanEditWish,
  sums: LoanSums,
  row: LoanStartRow | null,
  { books }: LoanEditLists,
) => {
  const { principal } = wish.loan;
  return startRowTax({
    loan: wish.loan,
    books,
    amount: row === null ? principal : startRowAmount(principal, sums.loan.principal, row.amount),
    wished: wish.tax,
    stored: row?.tax === undefined ? null : { ...row.tax, amount: row.amount },
  });
};

/**
 * An Account Loan with Installments has no payment field, so an edit leaves its stored
 * `monthlyPayment` and `monthlyPaymentIsManual` as they are. Ask it about the Loan being saved.
 */
export const keepsStoredPayment = (loan: Pick<Loan, 'startMode' | 'planKind'>): boolean =>
  loan.startMode === 'account' && loan.planKind === 'installments';

/**
 * Checks an edit on the Loan as it is `now` (null when it is gone), before every plan, the first
 * one too. Gives the Loan to write: the one the person saved, its payment worked out again unless
 * it was typed, or the stored one where `keepsStoredPayment` says so.
 */
export function checkLoanEdit(
  wish: LoanEditWish,
  now: LoanEditRead | null,
  lists: LoanEditLists,
): Result<Loan, LoanEditRefusal> {
  if (now === null) return err({ reason: 'gone' });
  if (wish.startRowId !== undefined && wish.startRowId !== (now.startRow?.id ?? null)) {
    return err({ reason: 'changed' });
  }
  const { sums, waiting } = now;
  const stored = sums.loan;
  const locked = loanStartLocked({
    payments: sums.paymentsMade > 0,
    otherMoney: sums.otherRows > 0,
  });
  if (locked && changesStart(wish.loan, stored)) return err({ reason: 'start-locked' });
  if (
    wish.loan.principal !== stored.principal &&
    loanAmountLocked(stored, now.startRow, lists.accounts)
  ) {
    return err({ reason: 'account-closed' });
  }
  const storedStart = now.startRow?.occurredOn ?? null;
  const problems = loanEditProblems(wish, sums, storedStart, waiting.length, lists, now.moreOn);
  if (problems.length > 0) return err({ reason: 'invalid', problems });
  if (!taxAfter(wish, sums, now.startRow, lists).ok) return err({ reason: 'tax-exceeds-amount' });
  if (keepsStoredPayment(wish.loan)) {
    const { monthlyPayment, monthlyPaymentIsManual } = stored;
    return ok({ ...wish.loan, monthlyPayment, monthlyPaymentIsManual });
  }
  const plan = editedInstallments(sums, wish.loan, waiting);
  return ok({ ...wish.loan, monthlyPayment: loanMonthlyPayment(wish.loan, plan) });
}

/** The Loan fields an edit does not write. Every other one is its own field. */
const NOT_WRITTEN: ReadonlySet<string> = new Set<keyof Loan>([
  'id',
  'archivedInstallmentCount',
  'isArchived',
  'sortOrder',
]);

const sameOwnFields = (a: Loan, b: Loan): boolean =>
  (Object.keys(a) as (keyof Loan)[]).every(
    (field) => NOT_WRITTEN.has(field) || a[field] === b[field],
  );

const sameStartRow = (a: LoanStartRow | null, b: LoanStartRow | null): boolean =>
  a?.id === b?.id &&
  a?.amount === b?.amount &&
  a?.occurredOn === b?.occurredOn &&
  (a?.tax?.taxAmount ?? null) === (b?.tax?.taxAmount ?? null) &&
  (a?.tax?.taxRate ?? null) === (b?.tax?.taxRate ?? null) &&
  (a?.tax?.taxLabel ?? null) === (b?.tax?.taxLabel ?? null) &&
  (a?.tax?.taxIsManual ?? false) === (b?.tax?.taxIsManual ?? false);

/**
 * The Loan carries the edit as `written`. A payment that was worked out, not typed, does not
 * count: it follows the Installments that wait at the save (`editedInstallments`), so two saves
 * of one wish can differ.
 */
function loanAsWritten(written: Loan, loan: Loan): boolean {
  const typed = written.monthlyPaymentIsManual;
  return sameOwnFields(typed ? written : { ...written, monthlyPayment: loan.monthlyPayment }, loan);
}

/** The first Principal row after the edit: a new amount only when the Loan's amount changed. */
function writtenStartRow(
  first: LoanEditRead,
  wish: LoanEditWish,
  lists: LoanEditLists,
): LoanStartRow | null {
  const { loan, startOn } = wish;
  if (first.startRow === null) return null;
  const tax = taxAfter(wish, first.sums, first.startRow, lists);
  const { id } = first.startRow;
  return {
    ...(id && { id }),
    amount: startRowAmount(loan.principal, first.sums.loan.principal, first.startRow.amount),
    occurredOn: startOn,
    ...(tax.ok ? { tax: tax.value } : {}),
  };
}

/** The edit changes the Loan's amount, its start date or one of its start fields. */
const changesMoney = (first: LoanEditRead, wish: LoanEditWish, lists: LoanEditLists): boolean =>
  wish.loan.principal !== first.sums.loan.principal ||
  changesStart(wish.loan, first.sums.loan) ||
  !sameStartRow(first.startRow, writtenStartRow(first, wish, lists));

/**
 * Nobody wrote the Loan itself since the `first` read; its Entries may differ. Own fields as read
 * are not enough: the edit can have landed and been turned back. So the stamp is as read too, or
 * the list order is the only thing that explains another one. An edit that changes money does not
 * take that explanation: written again, it would put back an amount that a person took away.
 */
function loanAsFirstRead(
  first: LoanEditRead,
  now: LoanEditRead,
  wish: LoanEditWish,
  lists: LoanEditLists,
): boolean {
  const before = first.sums.loan;
  const loan = now.sums.loan;
  return (
    sameOwnFields(before, loan) &&
    sameStartRow(first.startRow, now.startRow) &&
    before.isArchived === loan.isArchived &&
    before.archivedInstallmentCount === loan.archivedInstallmentCount &&
    first.createdAt === now.createdAt &&
    (first.updatedAt === now.updatedAt ||
      (before.sortOrder !== loan.sortOrder && !changesMoney(first, wish, lists)))
  );
}

/** A Loan edit that was sent to storage, with what is known of it. */
export interface SentLoanEdit {
  readonly wish: LoanEditWish;
  /** The read of the FIRST plan, never of a later one. */
  readonly first: LoanEditRead;
  /** The Loan as the last plan wrote it: what `checkLoanEdit` gave. */
  readonly written: Loan;
  /** A Delete Marker of this edit's own group is there: it replaced Installments, so it landed. */
  readonly ownMarker: boolean;
}

/** `landed`: it is stored, write nothing. `plan`: it is not, write `loan` on what waits now. */
export type LoanEditAnswer =
  | { readonly answer: 'landed' }
  | { readonly answer: 'plan'; readonly loan: Loan }
  | { readonly answer: 'refused'; readonly refusal: LoanEditRefusal };

/**
 * What to do with an edit that was sent, on a fresh read (null when the Loan is gone): it landed;
 * or only Entries or the list order changed, and it is planned again if it still passes its
 * checks; or it is refused. A Loan that anybody else wrote is `changed`, never planned again. So is
 * an edit that landed with no marker and was then changed again: nothing proves that it landed.
 */
export function answerLoanEdit(
  sent: SentLoanEdit,
  now: LoanEditRead | null,
  lists: LoanEditLists,
): LoanEditAnswer {
  const { wish, first, written } = sent;
  const asWritten =
    now !== null &&
    loanAsWritten(written, now.sums.loan) &&
    sameStartRow(writtenStartRow(first, wish, lists), now.startRow);
  if (sent.ownMarker || asWritten) return { answer: 'landed' };
  if (now !== null && !loanAsFirstRead(first, now, wish, lists)) {
    return { answer: 'refused', refusal: { reason: 'changed' } };
  }
  const checked = checkLoanEdit(wish, now, lists);
  return checked.ok
    ? { answer: 'plan', loan: checked.value }
    : { answer: 'refused', refusal: checked.error };
}
