import {
  type Category,
  type CategoryId,
  directionFor,
  isSubcategory,
  loanFitsEntry,
  nameKey,
} from '@/domain';
import { LOAN_KIND_TEXT } from '@/shared/lib/loan-text';

import { isSavedLoanRow, loanChoices, type LoanSlice } from './loan';
import type { SectionContext, SectionCore } from './section-model';

/** Which note against a payment entered twice: one that can be linked now, or a Scheduled Entry's. */
export type DoublePaymentNote = 'link' | 'scheduled';

const LOAN_PAYMENT_IDS: ReadonlySet<string> = new Set([
  'cat-housing-mortgage-payment',
  'cat-car-car-payment',
  'cat-education-student-loan-payment',
  'cat-bank-tax-and-legal-loan-payment',
]);

/** The same four as a person's own Subcategory. */
const LOAN_PAYMENT_NAMES: ReadonlySet<string> = new Set(
  ['Mortgage payment', 'Car payment', 'Student loan payment', LOAN_KIND_TEXT['loan-payment']].map(
    nameKey,
  ),
);

function isLoanPaymentChoice(id: CategoryId | null, categories: readonly Category[]): boolean {
  if (id === null) return false;
  if (LOAN_PAYMENT_IDS.has(id)) return true;
  const chosen = categories.find((category) => category.id === id);
  return (
    chosen !== undefined && isSubcategory(chosen) && LOAN_PAYMENT_NAMES.has(nameKey(chosen.name))
  );
}

/** The note for an Entry that looks like a Loan payment but is not linked to one (R34), else null. */
export function doublePaymentNote(
  slice: LoanSlice,
  core: SectionCore,
  ctx: SectionContext,
): DoublePaymentNote | null {
  const { loans, categories } = ctx;
  if (core.form !== 'entry' || slice.loanId !== null || isSavedLoanRow(slice)) return null;
  // Money that comes in does not pay the person's loan.
  if (directionFor(core.core.mode, core.core.isRefund) !== 'outflow') return null;
  if (loans === undefined || categories === undefined) return null;
  if (!isLoanPaymentChoice(core.core.subcategoryId, categories)) return null;
  if (ctx.scheduled === true) {
    // A paid occurrence keeps its schedule, but it no longer waits to be paid.
    const stored = slice.stored;
    if (stored !== null && stored.dueOn !== null && stored.status !== 'scheduled') return null;
    const paidBack = { currency: ctx.currency.code, direction: 'outflow' } as const;
    return loans.some((one) => loanFitsEntry(one.loan, one.remaining, paidBack))
      ? 'scheduled'
      : null;
  }
  return loanChoices(slice, core, ctx)?.length ? 'link' : null;
}
