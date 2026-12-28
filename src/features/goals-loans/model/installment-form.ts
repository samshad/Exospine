import {
  type CurrencyInfo,
  formatAmount,
  formatCivilDate,
  formatMoneyDisplay,
  type FormattingSettings,
  type Installment,
  installmentShares,
  type MinorUnits,
  type NumberMarks,
  splitInstallments,
} from '@/domain';

import type { LoanForm } from './loan-form';
import { previewText } from './loan-messages';

/** The month Terms offered as pills (Q11: only when the unit is months). */
export const TERM_PRESETS: readonly number[] = [6, 12, 24, 36, 48, 60];

/** A whole number of 1 or more written in digits; null for anything else. */
export function parseWhole(text: string): number | null {
  const trimmed = text.trim();
  const value = /^\d{1,6}$/.test(trimmed) ? Number(trimmed) : 0;
  return value >= 1 ? value : null;
}

/** The Term pills show only for an Installments plan counted in months. */
export const showsTerm = (form: LoanForm): boolean =>
  form.planKind === 'installments' && form.unit === 'monthly';

/** "Monthly" wording: every 1 month (Q11). */
export const isMonthlyPlan = (form: LoanForm): boolean =>
  form.unit === 'monthly' && parseWhole(form.everyText) === 1;

/**
 * The custom term as typed, for the check (null when none is typed). Not a whole number of 1 or
 * more gives a value `validateLoan` refuses.
 */
export function customTermMonths(form: LoanForm): number | null {
  if (!showsTerm(form) || form.termChoice !== 'custom' || form.customTermText.trim() === '') {
    return null;
  }
  return parseWhole(form.customTermText) ?? 0;
}

/** The Term in months in effect: a preset or a valid custom one. */
function termInEffect(form: LoanForm): number | null {
  if (!showsTerm(form) || form.termChoice === null) return null;
  return form.termChoice === 'custom' ? parseWhole(form.customTermText) : form.termChoice;
}

/**
 * The form as shown: a chosen Term sets the number of payments (the Term over the interval, rounded
 * up), and an unset payment shows the split's share over the `toMake` Installments of that count
 * (all of them for a new Loan; a saved open Loan's payment then follows its preview rows). Edits
 * stay on the stored form.
 */
export function shownForm(
  form: LoanForm,
  remaining: number,
  info: CurrencyInfo | null,
  marks: NumberMarks,
  toMake: (count: number) => number | null = (count) => count,
): LoanForm {
  const months = termInEffect(form);
  const every = parseWhole(form.everyText);
  const countText =
    months !== null && every !== null ? String(Math.ceil(months / every)) : form.countText;
  const count = parseWhole(countText);
  const making = count === null || remaining <= 0 ? null : toMake(count);
  const shares =
    making === null || making < 1 ? null : installmentShares(BigInt(remaining), making);
  const paymentText =
    form.paymentManual || shares === null || info === null
      ? form.paymentText
      : formatAmount(Number(shares.share), info, marks);
  return { ...form, countText, paymentText };
}

/** Splits what is left by the form's plan; null when the plan is not complete or cannot split. */
export function planInstallments(
  form: LoanForm,
  remaining: number,
  payEach: MinorUnits | null,
): Installment[] | null {
  const count = parseWhole(form.countText);
  const every = parseWhole(form.everyText);
  if (count === null || every === null) return null;
  const split = splitInstallments({
    remaining: remaining as MinorUnits,
    count,
    every,
    unit: form.unit,
    firstOn: form.firstDueDate,
    payEach,
  });
  return split.ok ? split.value : null;
}

/**
 * The preview line of the split (stories 75, 76), amounts as shown everywhere; null for no plan, or
 * one the line cannot say: rows before the last that differ.
 */
export function installmentPreview(
  plan: readonly Installment[] | null,
  info: CurrencyInfo,
  settings: FormattingSettings,
): string | null {
  const first = plan?.[0];
  const last = plan?.at(-1);
  if (first === undefined || last === undefined) return null;
  if (plan?.slice(0, -1).some((row) => row.amount !== first.amount)) return null;
  const amount = (minor: MinorUnits) => formatMoneyDisplay(minor, info, { settings });
  return previewText({
    count: plan?.length ?? 0,
    share: amount(first.amount),
    last: last.amount === first.amount ? null : amount(last.amount),
    first: formatCivilDate(first.dueOn),
    end: formatCivilDate(last.dueOn),
  });
}
