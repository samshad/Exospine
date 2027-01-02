import {
  type CategoryId,
  clampedMinorUnits,
  compareCivilDates,
  directionFor,
  ENTRY_KINDS,
  type Entry,
  evaluateAmountExpression,
  formatAmount,
  formCategories,
  isLoanKind,
  type LoanWriteRequest,
  type MinorUnits,
  LOAN_PAGE_TEXT,
  loanFitsEntry,
  loanPartOf,
  paymentCap,
  paymentCategoryFor,
  NO_CATEGORY_HELP,
} from '@/domain';
import { loanInterestView, type LoanInterestView } from '@/domain/loans/loan-interest-form';
import { loanChipText } from '@/shared/lib/chip-text';

import { editMessage, isLockedRow, linkMessage, loanWrites } from './loan-link-message';
import { loanPaymentChipText } from './loan-texts';
import type {
  LoanRowKind,
  SectionContext,
  SectionCore,
  SectionLoan,
  SectionModel,
  SectionStartContext,
} from './section-model';

/** The Entry's Loan link: the Loan, the kind the row saves as, and the saved row (when editing one). */
export interface LoanSlice {
  loanId: string | null;
  /** `standard` (or the stored kind of another special Entry) while unlinked. */
  kind: Entry['kind'];
  /** The Entry as stored: a loan row is read-only in its link; null on a new Entry. */
  stored: Entry | null;
  /** The interest field's text (a payment on an Account Loan). */
  interestText: string;
  /** The interest Category chosen now, for a Loan that has none; else null. */
  interestCategoryId: CategoryId | null;
}

/** A slice with no link; `stored` is the row the editor is on. */
const unlinked = (stored: Entry | null): LoanSlice => ({
  loanId: null,
  kind: 'standard',
  stored,
  interestText: '',
  interestCategoryId: null,
});

/** The interest field's text for the stored row: empty with none, or in a currency not known here. */
function storedInterestText(
  stored: Entry | null,
  { currencyByCode, marks }: Pick<SectionStartContext, 'currencyByCode' | 'marks'>,
): string {
  if (stored === null || stored.loanInterestAmount === null) return '';
  const info = currencyByCode(stored.currency);
  return info?.code === stored.currency ? formatAmount(stored.loanInterestAmount, info, marks) : '';
}

/** The loan kind a slice saves as (the Loan section's, whatever slice is handed over), else null. */
export function loanKindOf(slice: unknown): LoanRowKind | null {
  if (typeof slice !== 'object' || slice === null || !('kind' in slice)) return null;
  const kind = ENTRY_KINDS.find((one) => one === slice.kind);
  return kind !== undefined && isLoanKind(kind) ? kind : null;
}

/** True when the slice stands for a loan row that is already saved: its link is read-only. */
export const isSavedLoanRow = (slice: LoanSlice): boolean =>
  slice.stored !== null && isLoanKind(slice.stored.kind);

/** The Loan the slice links to; undefined when none, or when it names no known Loan. */
export function linkedLoan(slice: LoanSlice, ctx: SectionContext): SectionLoan | undefined {
  return ctx.loans?.find((one) => one.loan.id === slice.loanId);
}

/** What the picker offers: Loans of any Book that fit the Entry, plus the linked one; null off the Entry form. */
export function loanChoices(
  slice: LoanSlice,
  core: SectionCore,
  ctx: SectionContext,
): readonly SectionLoan[] | null {
  if (ctx.loans === undefined || core.form !== 'entry') return null;
  const linked = linkedLoan(slice, ctx);
  const own = linked === undefined ? [] : [linked];
  // A Loan link needs a Posted, non-repeating Entry (story 95).
  if (ctx.scheduled === true || compareCivilDates(core.core.occurredOn, ctx.today) > 0) return own;
  const entry = {
    currency: ctx.currency.code,
    direction: directionFor(core.core.mode, core.core.isRefund),
  };
  const fitting = ctx.loans.filter(
    (one) => one !== linked && loanFitsEntry(one.loan, one.remaining, entry),
  );
  return [...own, ...fitting];
}

export function amountOf(core: SectionCore, ctx: SectionContext): MinorUnits | null {
  if (core.form !== 'entry') return null;
  const amount = evaluateAmountExpression(core.core.amountText, ctx.currency, ctx.marks);
  return amount.ok ? amount.value.amount : null;
}

/** The line shown on a Principal row or waiting Installment, which only the Loan page changes, else null. */
export function lockedText(slice: LoanSlice): string | null {
  const { stored } = slice;
  return stored !== null && isLockedRow(stored) ? LOAN_PAGE_TEXT : null;
}

/**
 * The interest field of a payment on an Account Loan; null where the Entry has none. `left` makes
 * its errors show.
 */
export function interestViewOf(
  slice: LoanSlice,
  core: SectionCore,
  ctx: SectionContext,
  left: boolean,
): LoanInterestView | null {
  const one = linkedLoan(slice, ctx);
  const { categories, marks, settings } = ctx;
  const { stored } = slice;
  if (core.form !== 'entry' || categories === undefined || one === undefined) return null;
  if (loanKindOf(slice) !== 'loan-payment' || one.loan.startMode !== 'account') return null;
  if (stored !== null && isLockedRow(stored)) return null;
  if (ctx.accounts.some((a) => a.id === core.core.accountId && a.isClosed)) return null;
  const info = ctx.currencyByCode(one.loan.currency);
  if (info.code !== one.loan.currency) return null;
  // An old payment stored in another currency takes no interest; a new link has the form's currency.
  const paidIn = isSavedLoanRow(slice) ? stored?.currency : ctx.currency.code;
  if (paidIn !== one.loan.currency) return null;
  // What fits is what is left, plus the Loan part this posted payment has already paid.
  const own =
    isSavedLoanRow(slice) && stored?.status === 'posted'
      ? clampedMinorUnits(BigInt(loanPartOf(stored)))
      : 0;
  return loanInterestView({
    loan: one.loan,
    atMost: paymentCap(one.remaining, own),
    amount: amountOf(core, ctx),
    interestText: slice.interestText,
    chosenId: slice.interestCategoryId,
    left,
    categories: formCategories(categories, ctx.help ?? NO_CATEGORY_HELP, [
      slice.interestCategoryId,
    ]),
    info,
    marks,
    settings,
  });
}

/**
 * The interest the row saves with: zero for none, null for text that is no amount. The stored
 * interest stays unless the field was changed.
 */
function interestOf(slice: LoanSlice, core: SectionCore, ctx: SectionContext): number | null {
  const kept = slice.stored?.loanInterestAmount ?? 0;
  const view = interestViewOf(slice, core, ctx, false);
  if (view === null) return isSavedLoanRow(slice) ? kept : 0;
  return slice.interestText === storedInterestText(slice.stored, ctx) ? kept : view.interest;
}

/** What the row saves: the kind, the link, the interest and the Category a payment carries. */
function linkPatch(slice: LoanSlice, core: SectionCore, ctx: SectionContext) {
  const form = core.form === 'entry' ? core.core : null;
  const { stored } = slice;
  const one = linkedLoan(slice, ctx);
  const read = interestOf(slice, core, ctx);
  const loanInterestAmount = read ? clampedMinorUnits(BigInt(read)) : null;
  const paid = (loan: SectionLoan['loan']) => ({
    categoryId: paymentCategoryFor(loan, loanInterestAmount, slice.interestCategoryId),
    subcategoryId: null,
  });
  if (isSavedLoanRow(slice) && stored !== null) {
    const kept = {
      loanId: stored.loanId,
      kind: stored.kind,
      categoryId: stored.categoryId,
      subcategoryId: stored.subcategoryId,
      loanInterestAmount: stored.loanInterestAmount,
    };
    const changes =
      stored.kind === 'loan-payment' &&
      !isLockedRow(stored) &&
      one?.loan.startMode === 'account' &&
      one.loan.currency === stored.currency;
    return changes ? { ...kept, loanInterestAmount, ...paid(one.loan) } : kept;
  }
  if (slice.loanId !== null && form !== null && loanKindOf(slice) !== null) {
    // A new link: the Loan's Category for the payment, whichever Account pays (ADR 0036).
    return {
      loanId: slice.loanId,
      kind: slice.kind,
      loanInterestAmount,
      ...(one === undefined ? { categoryId: null, subcategoryId: null } : paid(one.loan)),
    };
  }
  return {
    loanId: null,
    kind: slice.kind,
    categoryId: form?.categoryId ?? null,
    subcategoryId: form?.subcategoryId ?? null,
    loanInterestAmount: null,
  };
}

/** The Loan section (03 §2.3.2 row 13): links the Entry to a Loan as a payment; a saved loan row shows its link read-only. */
export const loanSection: SectionModel<
  LoanSlice,
  'loanId' | 'loanInterestAmount',
  never,
  'kind' | 'categoryId' | 'subcategoryId',
  LoanWriteRequest
> = {
  id: 'loan',
  forms: 'entry',
  slot: 'details',
  row: 13,
  place: 2,
  fields: ['loanId', 'loanInterestAmount'],
  // The Loan row's Category and kind are the section's to write (a link sets both).
  claims: ['kind', 'categoryId', 'subcategoryId'],
  // A saved payment's picker is off, so the question takes the focus to the interest field.
  focusTarget: '#entry-loan [role="combobox"]:not(:disabled), #entry-loan-interest',
  errorTargets: { loanInterestAmount: '#entry-loan-interest' },
  start: (stored, ctx) => ({
    loanId: stored?.loanId ?? null,
    kind: stored?.kind ?? 'standard',
    stored,
    interestText: storedInterestText(stored, ctx),
    interestCategoryId: null,
  }),
  contextFacts: (slice) => ({ loanKind: loanKindOf(slice) }),
  dirty: (slice, initial) =>
    slice.loanId !== initial.loanId ||
    slice.interestText !== initial.interestText ||
    slice.interestCategoryId !== initial.interestCategoryId,
  validate(slice, core, ctx) {
    const kind = loanKindOf(slice);
    const one = linkedLoan(slice, ctx);
    if (kind === null || one === undefined || core.form !== 'entry') return {};
    const view = interestViewOf(slice, core, ctx, true);
    const amount = amountOf(core, ctx);
    const errors: Record<string, string> = {};
    // The question comes before every other message of the Loan.
    if (view !== null && view.question !== null) errors.loanQuestion = view.question.text;
    else if (amount !== null) {
      const next = { amount, date: core.core.occurredOn };
      const stored = isSavedLoanRow(slice) ? slice.stored : null;
      const interest = interestOf(slice, core, ctx);
      const message =
        stored === null
          ? linkMessage(next, one, ctx, interest)
          : editMessage(stored, next, one, ctx, interest);
      if (message !== null) errors.loanId = message;
    }
    const interestError = view?.error ?? view?.category?.error;
    if (interestError) errors.loanInterestAmount = interestError;
    return errors;
  },
  patch: (slice, core, _answer, ctx) => linkPatch(slice, core, ctx),
  writes: (slice, built, stored, ctx) => loanWrites(slice, built, stored, ctx),
  react(slice, before, after, ctx) {
    if (isSavedLoanRow(slice) || slice.loanId === null) return slice;
    const one = linkedLoan(slice, ctx);
    if (one === undefined || before.form !== 'entry' || after.form !== 'entry') return slice;
    // A change of Account currency or Side leaves a Loan the Entry no longer fits: the link goes.
    const account = ctx.accounts.find((a) => a.id === after.core.accountId);
    const entry = {
      currency: account?.currency ?? ctx.currency.code,
      direction: directionFor(after.core.mode, after.core.isRefund),
    };
    const stays = loanFitsEntry({ ...one.loan, isArchived: false }, 1, entry);
    return stays ? slice : unlinked(slice.stored);
  },
  next: () => unlinked(null),
  chip(slice, ctx) {
    const one = linkedLoan(slice, ctx);
    if (one === undefined) return null;
    return isSavedLoanRow(slice) ? loanChipText(one.loan.name) : loanPaymentChipText(one.loan.name);
  },
};
