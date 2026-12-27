import {
  BEFORE_LOAN_START_TEXT,
  checkLoanRowEdit,
  type CivilDate,
  type Entry,
  formatMoneyDisplay,
  isTooLarge,
  isWaitingInstallment,
  LOAN_PAGE_TEXT,
  type MinorUnits,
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

/** The message under the picker for a saved loan row's edit (03 §2.3.2, stories 100 to 102), else null. */
export function editMessage(
  stored: Entry,
  next: { amount: MinorUnits; date: CivilDate },
  one: SectionLoan,
  ctx: SectionContext,
): string | null {
  // Every Principal row is locked here, as a waiting Installment (the Loan page edits them).
  if (isLockedRow(stored)) return LOAN_PAGE_TEXT;
  const refusal = checkLoanRowEdit(
    stored,
    { ...stored, amount: next.amount, occurredOn: next.date },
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
  if (refusal.reason !== 'above-limit' || isTooLarge(one.remaining)) return null;
  const make = stored.kind === 'loan-forgiveness' ? forgiveCapText : paymentCapText;
  return make(moneyOf(one.remaining, one, ctx), one.loan.name, moneyOf(refusal.limit, one, ctx));
}

/** The message under the picker for a new link, before Save sees it (the pay dialog's rules), else null. */
export function linkMessage(
  next: { amount: MinorUnits; date: CivilDate },
  one: SectionLoan,
  ctx: SectionContext,
): string | null {
  // The Account is checked by the Entry's own validation, so none is handed to the plan.
  const plan = planPayment({
    loan: one.loan,
    remaining: one.remaining,
    amount: next.amount,
    date: next.date,
    today: ctx.today,
    accountId: null,
    waiting: [],
    startDate: one.startDate,
  });
  if (plan.ok) return null;
  const refusal = loanRefusalLine(plan.error);
  if (refusal !== undefined) return refusal;
  if (plan.error !== 'above-remaining' || isTooLarge(one.remaining)) return null;
  const left = moneyOf(one.remaining, one, ctx);
  return paymentCapText(left, one.loan.name, left);
}
