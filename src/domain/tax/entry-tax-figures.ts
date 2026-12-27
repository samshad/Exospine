import { NO_TAX_FIELDS, type Entry } from '../entries/entry';
import { evaluateAmountExpression, type ExpressionError } from '../money/amount-expression';
import type { NumberMarks } from '../money/amount-text';
import type { CurrencyInfo } from '../money/currency-registry';
import type { MinorUnits } from '../money/money';
import { err, ok, type Result } from '../result';
import { ENTRY_TAX_FIELDS, type EntryTaxState, type StoredTax, type TaxPick } from './entry-tax';
import { inclusiveTax, preTaxAmount } from './inclusive-tax';
import { parseTaxRate, type TaxRate } from './tax-rate';
import { taxRateDisplay } from './tax-rate-record';
import { TAX_WORD } from './tax-rate-texts';
import { taxStart, type TaxStartInput } from './tax-start';

type ResolvedPick = Exclude<TaxPick, { kind: 'start' }>;
type TaxFieldValues = Pick<Entry, (typeof ENTRY_TAX_FIELDS)[number]>;

export type EntryTaxProblem =
  | { readonly kind: 'rate-invalid' }
  | { readonly kind: 'tax-invalid' }
  | { readonly kind: 'tax-expression'; readonly code: ExpressionError }
  | { readonly kind: 'tax-exceeds-amount' };

export interface TaxFigures {
  readonly rate: TaxRate | null;
  readonly tax: MinorUnits;
  readonly preTax: MinorUnits;
}

/** The pick with a `start` pick settled through the start rule, so the section never shows a start. */
export function resolvedPick(
  state: EntryTaxState,
  input: Omit<TaxStartInput, 'origin'>,
): ResolvedPick {
  const { pick } = state;
  return pick.kind === 'start' ? taxStart({ ...input, origin: pick.origin }) : pick;
}

function rateOf(pick: ResolvedPick, marks: NumberMarks): Result<TaxRate | null, EntryTaxProblem> {
  if (pick.kind === 'rate') return ok(pick.rate.rate);
  if (pick.kind === 'custom') {
    const parsed = parseTaxRate(pick.rateText, marks);
    return parsed.ok ? ok(parsed.value) : err({ kind: 'rate-invalid' });
  }
  return ok(null);
}

function typedTax(
  text: string,
  currency: CurrencyInfo,
  marks: NumberMarks,
): Result<MinorUnits, EntryTaxProblem> {
  const typed = evaluateAmountExpression(text, currency, marks, { allowZero: true });
  if (typed.ok) return ok(typed.value.amount);
  const code = typed.error;
  if (code === 'too-many-decimals' || code === 'divide-by-zero' || code === 'too-large') {
    return err({ kind: 'tax-expression', code });
  }
  return err({ kind: 'tax-invalid' });
}

function taxOf(
  handText: string | null,
  rate: TaxRate | null,
  amount: MinorUnits,
  currency: CurrencyInfo,
  marks: NumberMarks,
): Result<MinorUnits, EntryTaxProblem> {
  if (handText !== null) return typedTax(handText, currency, marks);
  return rate === null ? err({ kind: 'tax-invalid' }) : ok(inclusiveTax(amount, rate));
}

/**
 * The tax inside the amount at the rate (half away from zero), or the typed tax; null with no tax
 * or no amount. A typed tax above the amount is a problem (02 §4.9.3 to 4.9.6, ADR 0039).
 */
export function entryTaxFigures(
  pick: ResolvedPick,
  handText: string | null,
  amount: MinorUnits | null,
  currency: CurrencyInfo,
  marks: NumberMarks,
): Result<TaxFigures | null, EntryTaxProblem> {
  if (pick.kind === 'none' || amount === null) return ok(null);
  const rate = rateOf(pick, marks);
  if (!rate.ok) return rate;
  const tax = taxOf(handText, rate.value, amount, currency, marks);
  if (!tax.ok) return tax;
  const preTax = preTaxAmount(amount, tax.value);
  if (!preTax.ok) return err({ kind: 'tax-exceeds-amount' });
  return ok({ rate: rate.value, tax: tax.value, preTax: preTax.value });
}

const keptFields = (stored: StoredTax): TaxFieldValues =>
  Object.fromEntries(ENTRY_TAX_FIELDS.map((field) => [field, stored[field]])) as TaxFieldValues;

/**
 * The five tax fields to save, agreeing with each other. A stored non-standard Entry and an
 * untouched one with the same amount keep what they have; otherwise the pick is written with its
 * own label and rate (the snapshot). Call it only when `entryTaxFigures` is ok.
 */
export function taxFieldsOnSave(
  state: EntryTaxState,
  pick: ResolvedPick,
  amount: MinorUnits,
  currency: CurrencyInfo,
  marks: NumberMarks,
): TaxFieldValues {
  const { stored } = state;
  if (stored !== null && stored.kind !== 'standard') return keptFields(stored);
  if (stored !== null && !state.touched && amount === stored.amount) return keptFields(stored);
  const figures = entryTaxFigures(pick, state.handText, amount, currency, marks);
  if (!figures.ok || figures.value === null) return NO_TAX_FIELDS;
  const { rate, tax } = figures.value;
  const taxIsManual = state.handText !== null;
  if (pick.kind === 'rate') {
    return {
      taxRateId: pick.rate.rateId,
      taxLabel: pick.rate.label === '' ? null : pick.rate.label,
      taxRate: rate,
      taxAmount: tax,
      taxIsManual,
    };
  }
  if (pick.kind === 'custom') {
    return { taxRateId: null, taxLabel: null, taxRate: rate, taxAmount: tax, taxIsManual };
  }
  return { taxRateId: null, taxLabel: null, taxRate: null, taxAmount: tax, taxIsManual: true };
}

/** A 0% rate still counts as tax (story 77). */
export const hasEntryTax = (pick: TaxPick): boolean => pick.kind !== 'none';

/** The rate's label, else "Tax". */
export const taxWord = (pick: TaxPick): string =>
  pick.kind === 'rate' && pick.rate.label !== '' ? pick.rate.label : TAX_WORD;

/**
 * What the convert notice says: a labelled rate as written, else the bare rate (Custom %, or a
 * stored rate with no label), and the tax when it can be read.
 */
export function convertTaxFacts(
  pick: ResolvedPick,
  handText: string | null,
  amount: MinorUnits | null,
  currency: CurrencyInfo,
  marks: NumberMarks,
): { display: string | null; rate: TaxRate | null; tax: MinorUnits | null } | null {
  if (!hasEntryTax(pick)) return null;
  const figures = entryTaxFigures(pick, handText, amount, currency, marks);
  const display =
    pick.kind === 'rate' && pick.rate.label !== '' ? taxRateDisplay(pick.rate, marks) : null;
  const rate = rateOf(pick, marks);
  return {
    display,
    rate: display === null && rate.ok ? rate.value : null,
    tax: figures.ok && figures.value !== null ? figures.value.tax : null,
  };
}
