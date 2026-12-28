import {
  BEFORE_LOAN_START_TEXT,
  type CategoryId,
  checkLoanRowEdit,
  type CivilDate,
  clampedMinorUnits,
  type Entry,
  formatMoneyDisplay,
  isLoanKind,
  isTooLarge,
  isWaitingInstallment,
  LOAN_PAGE_TEXT,
  type LoanWriteRequest,
  type MinorUnits,
  parseLoanId,
  planPayment,
} from '@/domain';

import { loanRefusalLine } from './loan-refusal';
import { forgiveCapText, paymentCapText } from './loan-texts';
import type { SectionContext, SectionLoan } from './section-model';

/** A saved Principal row or waiting Installment: only the Loan page changes it. */
export const isLockedRow = (stored: Entry): boolean =>
  stored.kind === 'loan-principal' || isWaitingInstallment(stored);

/** An amount of the Loan's currency as the person reads it. */
const moneyOf = (minor: number, one: SectionLoan, ctx: SectionContext): string =>
  formatMoneyDisplay(minor, ctx.currencyByCode(one.loan.currency), { settings: ctx.settings });

/**
 * The message under the picker for a saved loan row's edit (03 §2.3.2, stories 100 to 102), else
 * null. `interest` is null for text that is no amount: no limit is told until it is one.
 */
export function editMessage(
  stored: Entry,
  next: { amount: MinorUnits; date: CivilDate },
  one: SectionLoan,
  ctx: SectionContext,
  interest: number | null,
): string | null {
  // Every Principal row is locked here, as a waiting Installment (the Loan page edits them).
  if (isLockedRow(stored)) return LOAN_PAGE_TEXT;
  const refusal = checkLoanRowEdit(
    stored,
    {
      ...stored,
      amount: next.amount,
      occurredOn: next.date,
      loanInterestAmount: interest ? clampedMinorUnits(BigInt(interest)) : null,
    },
    // The date can change here, so it is checked against the Loan's Start date (none: no check).
    {
      startRowId: null,
      startDate: one.startDate ?? next.date,
      remaining: one.remaining,
      isArchived: false,
    },
  );
  if (refusal === null) return null;
  if (refusal.reason === 'locked') return LOAN_PAGE_TEXT;
  if (refusal.reason === 'before-start') return BEFORE_LOAN_START_TEXT;
  if (refusal.reason !== 'above-limit' || interest === null || isTooLarge(one.remaining)) {
    return null;
  }
  const make = stored.kind === 'loan-forgiveness' ? forgiveCapText : paymentCapText;
  return make(moneyOf(one.remaining, one, ctx), one.loan.name, moneyOf(refusal.limit, one, ctx));
}

/**
 * The message under the picker for a new link, before Save sees it (the pay dialog's rules), else
 * null. `interest` as in `editMessage`.
 */
export function linkMessage(
  next: { amount: MinorUnits; date: CivilDate },
  one: SectionLoan,
  ctx: SectionContext,
  interest: number | null,
): string | null {
  // The Account is checked by the Entry's own validation, so none is handed to the plan.
  const plan = planPayment({
    loan: one.loan,
    remaining: one.remaining,
    amount: next.amount,
    interest: interest ?? 0,
    date: next.date,
    today: ctx.today,
    accountId: null,
    waiting: [],
    startDate: one.startDate,
  });
  if (plan.ok) return null;
  const refusal = loanRefusalLine(plan.error);
  if (refusal !== undefined) return refusal;
  if (plan.error !== 'above-remaining' || interest === null || isTooLarge(one.remaining)) {
    return null;
  }
  const left = moneyOf(one.remaining, one, ctx);
  return paymentCapText(left, one.loan.name, left);
}

/**
 * What a saved link asks of its Loan, so that the waiting Installments follow the row. A saved row
 * whose Loan is in Recently Deleted asks nothing: no Installment waits, and it saves as any edit.
 */
export function loanWrites(
  link: { loanId: string | null; interestCategoryId: CategoryId | null },
  built: Entry,
  stored: Entry | null,
  { today, binnedLoanIds }: Pick<SectionContext, 'today' | 'binnedLoanIds'>,
): LoanWriteRequest[] {
  const id = link.loanId === null ? null : parseLoanId(link.loanId);
  if (id === null || !id.ok || !isLoanKind(built.kind)) return [];
  const { interestCategoryId } = link;
  if (stored !== null && isLoanKind(stored.kind)) {
    if (binnedLoanIds?.has(id.value)) return [];
    // A saved payment or forgiveness: its waiting Installments follow the amount.
    const { amount, loanInterestAmount } = stored;
    return [
      {
        type: 'loan-follow',
        loanId: id.value,
        stored: { amount, loanInterestAmount },
        next: {
          kind: built.kind,
          amount: built.amount,
          loanInterestAmount: built.loanInterestAmount,
        },
        interestCategoryId,
      },
    ];
  }
  return [
    {
      type: 'loan-pay',
      loanId: id.value,
      amount: built.amount,
      interest: built.loanInterestAmount ?? 0,
      interestCategoryId,
      date: built.occurredOn,
      today,
      accountId: built.accountId,
    },
  ];
}
