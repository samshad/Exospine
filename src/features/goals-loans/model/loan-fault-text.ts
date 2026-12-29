import {
  countedLabel,
  type CurrencyCode,
  type CurrencyInfo,
  type Entry,
  isSettled,
  isTooLarge,
  type Loan,
  loanActionsOffered,
  type LoanFault,
  loanPartOf,
  loanRemaining,
  type LoanSums,
  paymentDirection,
  sumTotals,
  type TotalAmount,
} from '@/domain';

import { loanLocks } from './loan-editor';
import { EDIT_LOAN_TEXT, RESPREAD_TEXT } from './loan-text';

/** The notice on the Loan page about a Loan that is stored wrong (#663, fix 2). */
export interface LoanFaultNoticeText {
  /** The first line says what is wrong, the others what to do. */
  readonly lines: readonly [string, ...string[]];
  /** With the button "Edit loan". */
  readonly edit: boolean;
}

/** The Loan as stored: its sums, and what waits on it. */
export interface LoanFaultState extends LoanSums {
  readonly settled: boolean;
  readonly waiting: TotalAmount;
  /** The start row is gone (`startRowGone`); left out reads as false. */
  readonly startGone?: boolean;
  /** The Loan's amount is read-only (`loanAmountLocked`, or `startGone`); left out reads as false. */
  readonly amountLocked?: boolean;
  /** Its side and currency are read-only (`startRowOnClosedAccount`); left out reads as false. */
  readonly rowLocked?: boolean;
}

/** How amounts read; the hook fills it in from `useFormatting` and `totalAmountText`. */
export interface MoneyWords {
  readonly findCurrency: (code: CurrencyCode) => CurrencyInfo;
  readonly money: (amount: TotalAmount, code: CurrencyCode) => string;
}

const FIX_COUNT_TEXT = `To fix it, open ${EDIT_LOAN_TEXT}, change the number of payments and save. Then look at the dates. Change the number again if you need to.`;
const RESTORE_FIRST_TEXT = 'To fix it, restore the loan first.';

const PAYMENT_NOUN = { singular: 'payment', plural: 'payments' } as const;

/** What the wrong payments have in common; it decides which steps can be named. */
interface Mixed {
  readonly loan: Loan;
  readonly payments: readonly Entry[];
  readonly one: boolean;
  /** How many are in the Loan's currency (wrong side only), so they count. */
  readonly counted: number;
  /** The one currency the Loan could go back to; null when the payments do not agree on it. */
  readonly old: CurrencyCode | null;
  /** Started less the payments that match, less Forgiven. */
  readonly room: TotalAmount;
  /**
   * Lent or Borrowed and the currency are open once the wrong payments are off the Loan; never
   * where `LoanFaultState.rowLocked` holds.
   */
  readonly startOpen: boolean;
  /** See `LoanFaultState.startGone`. */
  readonly startGone: boolean;
  /** See `LoanFaultState.amountLocked`. */
  readonly amountLocked: boolean;
}

function readMixed(state: LoanFaultState, payments: readonly Entry[]): Mixed {
  const { loan, paid } = state;
  const counted = payments.filter((row) => row.currency === loan.currency);
  const wrong = sumTotals(counted.map(loanPartOf));
  const matching = isTooLarge(paid) || isTooLarge(wrong) ? paid : paid - wrong;
  const [first, ...more] = new Set(payments.map((row) => row.currency));
  const oneCurrency = first !== undefined && more.length === 0;
  const rightSide = payments.every((row) => row.direction === paymentDirection(loan));
  const others = state.otherRows > counted.length;
  return {
    loan,
    payments,
    one: payments.length === 1,
    counted: counted.length,
    old: oneCurrency && rightSide ? first : null,
    room: loanRemaining(state.started, matching, state.forgiven),
    startOpen: !loanLocks(loan, others, others).start && state.rowLocked !== true,
    startGone: state.startGone === true,
    amountLocked: state.amountLocked === true,
  };
}

/** Some payments are in another currency than the Loan. */
const hasForeign = ({ counted, payments }: Mixed): boolean => counted < payments.length;

/**
 * `room`, and what would be left of it once the wrong payments count, by the numbers a person
 * reads: 30,000 JPY is more than 1,000.00 EUR, for the Loan keeps its number when its currency is
 * set back. In the smallest step of the currencies at hand; null when too large to count.
 */
function leftByNumber({ loan, payments, room }: Mixed, words: MoneyWords) {
  if (isTooLarge(room)) return null;
  const exponentOf = (code: CurrencyCode) => words.findCurrency(code).exponent;
  const most = Math.max(...[loan, ...payments].map((row) => exponentOf(row.currency)));
  const scaled = (amount: number, code: CurrencyCode) =>
    BigInt(amount) * 10n ** BigInt(most - exponentOf(code));
  const start = scaled(room, loan.currency);
  const left = payments.reduce((sum, row) => sum - scaled(loanPartOf(row), row.currency), start);
  return { start, left, scaled };
}

function whatIsWrong(mixed: Mixed, words: MoneyWords): string {
  const { loan, payments } = mixed;
  const [payment] = payments;
  if (!mixed.one || payment === undefined) {
    return `${countedLabel(payments.length, PAYMENT_NOUN)} don't match this loan.`;
  }
  const amount = words.money(payment.amount, payment.currency);
  return hasForeign(mixed)
    ? `A payment of ${amount} is in ${payment.currency}, but this loan is in ${loan.currency}. It doesn't count toward the loan.`
    : `A payment of ${amount} went the wrong way for this loan. It says you ${loan.direction}.`;
}

const nothingLeftText = (one: boolean): string =>
  one
    ? "Nothing is left on this loan. If the payment doesn't belong here, delete it."
    : "Nothing is left on this loan. If the payments don't belong here, delete them.";

function tooMuchText(mixed: Mixed): string {
  const { loan, one } = mixed;
  const check = one
    ? "This payment is more than this loan can take. Don't delete it: you couldn't put it back. Check the amount of the payment"
    : "These payments are more than this loan can take. Don't delete them: you couldn't put them back. Check the amounts of the payments";
  if (mixed.startGone) {
    return `${check}. An entry added later now comes first on this loan, so the loan amount can't be changed.`;
  }
  if (mixed.amountLocked) {
    return `${check}. The loan's account is closed, so the loan amount can't be changed.`;
  }
  const look = `${check} and the amount of the loan.`;
  // With the currency in the same save, the Installments would add up to more than is left.
  return hasForeign(mixed) && loan.planKind === 'installments'
    ? `${look} If the loan is for more, change only its amount in ${EDIT_LOAN_TEXT} first.`
    : `${look} If the loan is for more, change its amount in ${EDIT_LOAN_TEXT}.`;
}

/** The step that sets the currency back; null when it could not leave the Loan whole. */
function currencyBackText(
  mixed: Mixed,
  old: CurrencyCode,
  waiting: TotalAmount,
  words: MoneyWords,
): string | null {
  const { loan } = mixed;
  const decimals = words.findCurrency(loan.currency).exponent;
  const oldDecimals = words.findCurrency(old).exponent;
  // With other decimals the same number is another stored amount, which a locked save refuses.
  if (mixed.amountLocked && oldDecimals !== decimals) return null;
  const back = `If the loan is in ${old}, change it back in ${EDIT_LOAN_TEXT}`;
  const sums = leftByNumber(mixed, words);
  if (loan.planKind !== 'installments' || sums === null || isTooLarge(waiting)) return `${back}.`;
  // With other decimals the amount is another one, and that save spreads all of it.
  const waits = oldDecimals === decimals ? sums.scaled(waiting, loan.currency) : sums.start;
  if (waits <= sums.left) return `${back}.`;
  // Respread is not offered on a settled Loan, so what waits could not be taken off.
  return sums.left === 0n ? null : `${back}, then press ${RESPREAD_TEXT}.`;
}

/** The steps when the payments are right and the Loan is not; null when they are not open. */
function paymentRightText(mixed: Mixed, waiting: TotalAmount, words: MoneyWords): string | null {
  if (!mixed.startOpen) return null;
  if (mixed.old !== null) return currencyBackText(mixed, mixed.old, waiting, words);
  if (hasForeign(mixed)) return null;
  return mixed.one
    ? `If the payment is right, delete it, change the loan in ${EDIT_LOAN_TEXT}, then restore the payment from Recently Deleted.`
    : `If the payments are right, delete them, change the loan in ${EDIT_LOAN_TEXT}, then restore the payments from Recently Deleted.`;
}

/** The steps when the Loan is right and the payments are not. */
function loanRightText(mixed: Mixed): string {
  const { loan, one } = mixed;
  const [noun, it] = one ? ['payment', 'it'] : ['payments', 'them'];
  const drop = `If the loan is right, delete the ${noun}`;
  const { respread } = loanActionsOffered(loan, isSettled(mixed.room));
  if (!hasForeign(mixed)) {
    return respread
      ? `${drop}, press ${RESPREAD_TEXT} and record ${it} again.`
      : `${drop} and record ${it} again.`;
  }
  const worth = one ? 'the amount it was' : 'the amounts they were';
  const again = `again, with ${worth} worth in ${loan.currency}.`;
  return respread
    ? `${drop} and press ${RESPREAD_TEXT}. Then record the ${noun} ${again}`
    : `${drop}. Then record ${it} ${again}`;
}

/** What to do about the payments; no line names a button or a field that is not there. */
function mixedSteps(mixed: Mixed, state: LoanFaultState, words: MoneyWords): string[] {
  if (mixed.loan.isArchived) return [RESTORE_FIRST_TEXT];
  if (state.settled && mixed.counted === 0) return [nothingLeftText(mixed.one)];
  const sums = leftByNumber(mixed, words);
  if (sums !== null && sums.left < 0n) return [tooMuchText(mixed)];
  const paymentRight = paymentRightText(mixed, state.waiting, words);
  return [...(paymentRight === null ? [] : [paymentRight]), loanRightText(mixed)];
}

/** What the notice says about `fault`, by the state of the Loan. */
export function loanFaultNotice(
  fault: LoanFault,
  state: LoanFaultState,
  words: MoneyWords,
): LoanFaultNoticeText {
  if (fault.kind === 'mixed') {
    const mixed = readMixed(state, fault.payments);
    return { lines: [whatIsWrong(mixed, words), ...mixedSteps(mixed, state, words)], edit: false };
  }
  const amount = (total: TotalAmount) => words.money(total, state.loan.currency);
  const wrong = `This loan has too many Installments. ${amount(fault.waiting)} is waiting, but only ${amount(fault.left)} is left.`;
  return { lines: [wrong, FIX_COUNT_TEXT], edit: true };
}
