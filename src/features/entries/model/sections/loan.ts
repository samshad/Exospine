import {
  compareCivilDates,
  countedCategoryFor,
  directionFor,
  ENTRY_KINDS,
  type Entry,
  evaluateAmountExpression,
  isLoanKind,
  type LoanWriteRequest,
  type MinorUnits,
  LOAN_PAGE_TEXT,
  loanFitsEntry,
  parseLoanId,
} from '@/domain';
import { loanChipText } from '@/shared/lib/chip-text';

import { editMessage, isLockedRow, linkMessage } from './loan-link-message';
import { loanPaymentChipText } from './loan-texts';
import type {
  LoanRowKind,
  SectionContext,
  SectionCore,
  SectionLoan,
  SectionModel,
} from './section-model';

/** The Entry's Loan link: the Loan, the kind the row saves as, and the saved row (when editing one). */
export interface LoanSlice {
  loanId: string | null;
  /** `standard` (or the stored kind of another special Entry) while unlinked. */
  kind: Entry['kind'];
  /** The Entry as stored: a loan row is read-only in its link; null on a new Entry. */
  stored: Entry | null;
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
  if (ctx.scheduled === true || compareCivilDates(core.core.date, ctx.today) > 0) return own;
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

/** What the row saves: the kind, the link and the Category a payment on this Loan carries. */
function linkPatch(slice: LoanSlice, core: SectionCore, ctx: SectionContext) {
  const form = core.form === 'entry' ? core.core : null;
  const { stored } = slice;
  if (isSavedLoanRow(slice) && stored !== null) {
    return {
      loanId: stored.loanId,
      kind: stored.kind,
      categoryId: stored.categoryId,
      subcategoryId: stored.subcategoryId,
    };
  }
  const one = linkedLoan(slice, ctx);
  if (slice.loanId !== null && form !== null && loanKindOf(slice) !== null) {
    // A new link: the counted Category of a No-account Loan, whichever Account pays (ADR 0036).
    return {
      loanId: slice.loanId,
      kind: slice.kind,
      categoryId: one === undefined ? null : countedCategoryFor(one.loan),
      subcategoryId: null,
    };
  }
  return {
    loanId: null,
    kind: slice.kind,
    categoryId: form?.categoryId ?? null,
    subcategoryId: form?.subcategoryId ?? null,
  };
}

/** The Loan section (03 §2.3.2 row 13): links the Entry to a Loan as a payment; a saved loan row shows its link read-only. */
export const loanSection: SectionModel<
  LoanSlice,
  'loanId',
  never,
  'kind' | 'categoryId' | 'subcategoryId',
  LoanWriteRequest
> = {
  id: 'loan',
  forms: 'entry',
  slot: 'details',
  row: 13,
  place: 2,
  fields: ['loanId'],
  // The Loan row's Category and kind are the section's to write (a link sets both).
  claims: ['kind', 'categoryId', 'subcategoryId'],
  focusTarget: '#entry-loan [role="combobox"]',
  start: (stored) => ({
    loanId: stored?.loanId ?? null,
    kind: stored?.kind ?? 'standard',
    stored,
  }),
  contextFacts: (slice) => ({ loanKind: loanKindOf(slice) }),
  dirty: (slice, initial) => slice.loanId !== initial.loanId,
  validate(slice, core, ctx) {
    const kind = loanKindOf(slice);
    const one = linkedLoan(slice, ctx);
    const amount = amountOf(core, ctx);
    if (kind === null || one === undefined || amount === null || core.form !== 'entry') return {};
    const next = { amount, date: core.core.date };
    const stored = isSavedLoanRow(slice) ? slice.stored : null;
    const message =
      stored === null ? linkMessage(next, one, ctx) : editMessage(stored, next, one, ctx);
    return message === null ? {} : { loanId: message };
  },
  patch: (slice, core, _answer, ctx) => linkPatch(slice, core, ctx),
  writes(slice, built, stored, ctx) {
    const id = slice.loanId === null ? null : parseLoanId(slice.loanId);
    if (id === null || !id.ok || !isLoanKind(built.kind)) return [];
    if (stored !== null && isLoanKind(stored.kind)) {
      // A saved payment or forgiveness: its waiting Installments follow the amount.
      return [
        {
          type: 'loan-follow',
          loanId: id.value,
          stored: { amount: stored.amount },
          next: { kind: built.kind, amount: built.amount },
        },
      ];
    }
    return [
      {
        type: 'loan-pay',
        loanId: id.value,
        amount: built.amount,
        date: built.occurredOn,
        today: ctx.today,
        accountId: built.accountId,
      },
    ];
  },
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
    return stays ? slice : { loanId: null, kind: 'standard', stored: slice.stored };
  },
  next: () => ({ loanId: null, kind: 'standard', stored: null }),
  chip(slice, ctx) {
    const one = linkedLoan(slice, ctx);
    if (one === undefined) return null;
    return isSavedLoanRow(slice) ? loanChipText(one.loan.name) : loanPaymentChipText(one.loan.name);
  },
};
