import {
  type CurrencyInfo,
  editInstallmentCount,
  evaluateAmountExpression,
  formatAmount,
  formatMoneyDisplay,
  type FormattingSettings,
  type Installment,
  keepsStoredPayment,
  largestShare,
  type Loan,
  type LoanSums,
  type MinorUnits,
  type NumberMarks,
  type StoredPlan,
} from '@/domain';

import type { LoanForm } from './loan-form';
import { payBelowShareText } from './loan-messages';

/** What "You pay each time" says: null when empty, else the amount, or that it is none. */
export function payEachOf(
  form: Pick<LoanForm, 'payEachText'>,
  info: CurrencyInfo,
  marks: NumberMarks,
): MinorUnits | 'payment-invalid' | null {
  if (form.payEachText.trim() === '') return null;
  const read = evaluateAmountExpression(form.payEachText, info, marks);
  return read.ok ? read.value.amount : 'payment-invalid';
}

/**
 * The draft's payment fields. On an Account Loan with Installments (`account`) "You pay each time"
 * is the field: the old one is not shown and its stored values are written as they are. `typed` is
 * the old field's amount when it was typed; `bad`: the field shown holds no amount.
 */
export function draftPayment(
  form: LoanForm,
  stored: Loan | null,
  info: CurrencyInfo,
  marks: NumberMarks,
) {
  if (keepsStoredPayment(form)) {
    const payEach = payEachOf(form, info, marks);
    const bad = payEach === 'payment-invalid';
    const fields = {
      monthlyPayment: stored?.monthlyPayment ?? null,
      monthlyPaymentIsManual: stored?.monthlyPaymentIsManual ?? false,
      installmentPaymentAmount: payEach === 'payment-invalid' ? null : payEach,
    };
    return { account: true, typed: null, bad, fields };
  }
  const read = evaluateAmountExpression(form.paymentText, info, marks);
  const typed = form.paymentManual && read.ok && read.value.amount > 0 ? read.value.amount : null;
  const manual = form.planKind === 'installments' && form.paymentManual;
  const fields = {
    monthlyPayment: typed,
    monthlyPaymentIsManual: manual,
    installmentPaymentAmount: null,
  };
  return { account: false, typed, bad: manual && typed === null, fields };
}

/**
 * The text for `payment-below-share`: the least each payment can be, over the Installments the save
 * makes of `remaining`. Null when there is no such split.
 */
export function belowShareText(
  plan: { loan: Loan; stored: StoredPlan | undefined; remaining: MinorUnits },
  info: CurrencyInfo,
  settings: FormattingSettings,
): string | null {
  const { loan, stored, remaining } = plan;
  const left = BigInt(remaining);
  const count = stored ? editInstallmentCount(stored, loan, left) : loan.installmentCount;
  const least = count === null || count < 1 ? null : largestShare(left, count);
  return least === null
    ? null
    : payBelowShareText(formatMoneyDisplay(Number(least), info, { settings }));
}

/**
 * A saved open Loan: a payment that was not typed is the first of the rows the preview shows, and
 * empty when there are none. An archived Loan keeps the form as `shownForm` filled it.
 */
export function withPlanPayment(
  form: LoanForm,
  plan: readonly Installment[] | null,
  sums: LoanSums | null | undefined,
  info: CurrencyInfo,
  marks: NumberMarks,
): LoanForm {
  if (!sums || sums.loan.isArchived || form.planKind !== 'installments' || form.paymentManual) {
    return form;
  }
  const first = plan?.[0];
  return { ...form, paymentText: first ? formatAmount(first.amount, info, marks) : '' };
}
