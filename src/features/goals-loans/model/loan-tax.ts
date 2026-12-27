import {
  type Book,
  canCarryFinancedTax,
  type CurrencyCode,
  type CurrencyInfo,
  type EntryTaxState,
  entryTaxFigures,
  type Loan,
  type MinorUnits,
  NO_TAX_FIELDS,
  type NumberMarks,
  resolvedPick,
  sameEntryTax,
  startEntryTax,
  type StartTax,
  type TaxPick,
  type TaxRateRecord,
  startRowAmount,
  taxFieldsOnSave,
  taxProblemErrors,
  withAmountChanged,
} from '@/domain';
import { TAX_EXCEEDS_TEXT } from '@/shared/lib/tax-exceeds-text';
import { TAX_INVALID_TEXT } from '@/shared/lib/tax-invalid-text';

import type { LoanForm } from './loan-form';

/** An edit of the form: a new amount asks to check a tax typed in it, as in the Entry editor. */
export const withTaxToCheck = (
  { tax, amountText }: LoanForm,
  patch: Partial<LoanForm>,
): Partial<LoanForm> =>
  tax === undefined || patch.amountText === undefined || patch.amountText === amountText
    ? patch
    : { ...patch, tax: withAmountChanged(tax) };

/** The saved start row of a Loan: what it holds today. */
export interface LoanStartTaxRow {
  readonly amount: MinorUnits;
  readonly tax?: StartTax;
}

const NO_TAX: EntryTaxState = {
  pick: { kind: 'none' },
  handText: null,
  amountChanged: false,
  touched: false,
  stored: null,
};

/** What the Tax part of a Loan form starts on: the start row's tax, else "No tax". */
export function startLoanTax(
  row: LoanStartTaxRow | null,
  info: CurrencyInfo | null,
  marks: NumberMarks,
): EntryTaxState {
  if (!row?.tax || info === null) return NO_TAX;
  // `standard`, so that a save works the fields out as it does for an Entry.
  const stored = { ...row.tax, kind: 'standard' as const, amount: row.amount, currency: info.code };
  return startEntryTax(stored, info, marks);
}

/** A choice of the form that can take the tax away. */
export type TaxChoice = 'direction' | 'startMode' | 'bookId';
const TAX_CHOICES: readonly TaxChoice[] = ['direction', 'startMode', 'bookId'];

/** The choices pressed so far, the last one last. */
export const pressedChoices = (
  pressed: readonly TaxChoice[],
  patch: Partial<LoanForm>,
): readonly TaxChoice[] => {
  const now = TAX_CHOICES.filter((choice) => patch[choice] !== undefined);
  return [...pressed.filter((choice) => !now.includes(choice)), ...now];
};

/** The stored tax this save removes, and the choice it is said under. */
export interface GoneTax {
  readonly under: TaxChoice;
  readonly tax: MinorUnits;
  readonly currency: CurrencyCode;
  /** The amount in the form reads as the stored one. */
  readonly amountKept: boolean;
}

/** Whether this choice of the Loan takes the tax away by itself: no start that has it carries one. */
function takesTax(choice: TaxChoice, loan: Loan, books: readonly Book[]): boolean {
  const { direction, startMode, accountId, bookId } = loan;
  const own = { direction: { direction }, startMode: { startMode, accountId }, bookId: { bookId } };
  const starts = (['borrowed', 'lent'] as const).flatMap((side) =>
    books.map((book) => ({
      direction: side,
      startMode: 'none' as const,
      accountId: null,
      bookId: book.id,
      ...own[choice],
    })),
  );
  return !starts.some((start) => canCarryFinancedTax(start, start.bookId, books));
}

function goneTax({ pressed, loan, stored, row, books }: LoanTaxContext): GoneTax | null {
  const tax = row?.tax?.taxAmount ?? (0 as MinorUnits);
  if (loan === null || stored === null || tax <= 0) return null;
  if (canCarryFinancedTax(loan, loan.bookId, books)) return null;
  const takes = (choice: TaxChoice) => takesTax(choice, loan, books);
  // None pressed: an older app saved the Loan so, and left the tax on its row.
  const under = pressed.findLast(takes) ?? TAX_CHOICES.find(takes);
  if (under === undefined) return null;
  const amountKept = loan.principal === stored.principal && loan.currency === stored.currency;
  return { under, tax, currency: stored.currency, amountKept };
}

export interface LoanTaxContext {
  readonly pressed: readonly TaxChoice[];
  /** What the person changed; undefined while the Tax part is as it started. */
  readonly edited: EntryTaxState | undefined;
  readonly start: EntryTaxState;
  /** The Loan the form describes. */
  readonly loan: Loan | null;
  readonly stored: Loan | null;
  readonly row: LoanStartTaxRow | null;
  readonly books: readonly Book[];
  readonly taxEnabled: boolean;
  readonly info: CurrencyInfo | null;
  readonly marks: NumberMarks;
  /** A Save was pressed while the tax did not read. */
  readonly tried: boolean;
}

/** The slice as shown: what follows the amount is worked out from the amount of this save. */
function shownSlice(ctx: LoanTaxContext, amount: MinorUnits | null): EntryTaxState {
  if (ctx.edited !== undefined) return ctx.edited;
  const { stored } = ctx.start;
  if (stored === null || amount === null || amount === stored.amount) return ctx.start;
  // A rate's tax follows the amount; Hand-entered Tax stays, to be checked.
  if (!stored.taxIsManual && stored.taxRate !== null) return { ...ctx.start, handText: null };
  return withAmountChanged(ctx.start);
}

export function loanTax(ctx: LoanTaxContext) {
  const { loan, stored, row, info, marks, books } = ctx;
  // A saved Loan whose start row was deleted has no row to hold a tax.
  const hasRow = stored === null || row !== null;
  const carries = hasRow && loan !== null && canCarryFinancedTax(loan, loan.bookId, books);
  const principal = loan !== null && loan.principal > 0 ? loan.principal : null;
  const amount =
    principal === null || stored === null || row === null
      ? principal
      : startRowAmount(principal, stored.principal, row.amount);
  const slice = shownSlice(ctx, amount);
  const pick = resolvedPick(slice, { bookKind: null, taxEnabled: false, defaultRate: null });
  const changed = ctx.edited !== undefined && !sameEntryTax(ctx.edited, ctx.start);
  const figures =
    carries && amount !== null && info !== null
      ? entryTaxFigures(pick, slice.handText, amount, info, marks)
      : null;
  const problem = figures !== null && !figures.ok ? figures.error : null;
  const taxed = row?.tax !== undefined && (row.tax.taxRate !== null || row.tax.taxAmount !== null);
  // In a new currency the stored minor units are another sum, so the tax shown is saved.
  const recurrency = taxed && stored !== null && loan !== null && loan.currency !== stored.currency;
  // A tax left alone on an amount left alone is not judged again, so a rename is never blocked.
  const judged =
    changed || recurrency || (row !== null && amount !== null && amount !== row.amount);
  const errors =
    problem !== null &&
    info !== null &&
    // A new currency can leave a typed tax that does not read, and Save is then off: say why.
    (ctx.tried || recurrency || problem.kind === 'tax-exceeds-amount')
      ? taxProblemErrors(problem, info, marks, {
          invalid: TAX_INVALID_TEXT,
          exceeds: TAX_EXCEEDS_TEXT,
        })
      : {};
  /** What the save is given; undefined keeps what the start row has. */
  const wished = (): StartTax | undefined => {
    if (!carries) return taxed ? NO_TAX_FIELDS : undefined;
    // Also for a tax typed back to what it was: beside a new amount it is saved as shown.
    const given = ctx.edited !== undefined || recurrency;
    if (!given || !judged || amount === null || info === null) return undefined;
    const typed = recurrency ? { ...slice, touched: true } : slice;
    return taxFieldsOnSave(typed, pick, amount, info, marks);
  };
  return {
    shown: carries && (ctx.taxEnabled || problem !== null || changed || recurrency),
    slice,
    pick,
    amount,
    errors,
    blocked: problem !== null && judged,
    wished: wished(),
    gone: goneTax(ctx),
  };
}

/** What the Tax part of the Loan form draws. */
export interface LoanTaxData {
  readonly shown: boolean;
  readonly slice: EntryTaxState;
  readonly pick: Exclude<TaxPick, { kind: 'start' }>;
  readonly amount: MinorUnits | null;
  readonly rates: readonly TaxRateRecord[];
  readonly errors: Readonly<{ taxRate?: string; taxAmount?: string }>;
  readonly gone: GoneTax | null;
}
