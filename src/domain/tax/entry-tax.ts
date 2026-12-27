import type { Entry } from '../entries/entry';
import { currencyInfoFor, type CurrencyInfo } from '../money/currency-registry';
import { formatAmount, type NumberMarks } from '../money/amount-text';
import { inclusiveTax } from './inclusive-tax';
import { formatTaxRate, type TaxRate } from './tax-rate';
import type { TaxStartOrigin } from './tax-start';

/** The one list of the tax fields an Entry stores. */
export const ENTRY_TAX_FIELDS = [
  'taxRateId',
  'taxLabel',
  'taxRate',
  'taxAmount',
  'taxIsManual',
] as const;

/** What the Entry stores today: its tax fields, with what they are read against. */
export type StoredTax = Pick<
  Entry,
  'kind' | 'amount' | 'currency' | (typeof ENTRY_TAX_FIELDS)[number]
>;

/** A rate as an Entry keeps it: id and label may be gone or changed in Settings since. */
export interface TaxRateSnapshot {
  readonly rateId: string | null;
  readonly label: string;
  readonly rate: TaxRate;
}

export type TaxPick =
  | { readonly kind: 'start'; readonly origin: TaxStartOrigin }
  | { readonly kind: 'none' }
  | { readonly kind: 'rate'; readonly rate: TaxRateSnapshot }
  | { readonly kind: 'custom'; readonly rateText: string }
  | { readonly kind: 'hand-only' };

/** The Tax section's state: the pick, a typed tax, and what it started from. */
export interface EntryTaxState {
  readonly pick: TaxPick;
  readonly handText: string | null;
  readonly amountChanged: boolean;
  readonly touched: boolean;
  readonly stored: StoredTax | null;
}

/** A Goal-prefilled New Entry starts on No tax (O2). */
export const PREFILLED_TAX: EntryTaxState = {
  pick: { kind: 'start', origin: 'prefilled' },
  handText: null,
  amountChanged: false,
  touched: false,
  stored: null,
};

function storedPick(stored: StoredTax, marks: NumberMarks): TaxPick {
  if (stored.taxRate !== null) {
    if (stored.taxRateId !== null || stored.taxLabel !== null) {
      return {
        kind: 'rate',
        rate: { rateId: stored.taxRateId, label: stored.taxLabel ?? '', rate: stored.taxRate },
      };
    }
    return { kind: 'custom', rateText: formatTaxRate(stored.taxRate, marks) };
  }
  return stored.taxAmount !== null ? { kind: 'hand-only' } : { kind: 'none' };
}

/** A stored rate tax whose amount is not what the rate works out to (a CSV or Sync row). */
const offRate = (stored: StoredTax): boolean =>
  stored.taxRate !== null &&
  stored.taxAmount !== null &&
  stored.taxAmount !== inclusiveTax(stored.amount, stored.taxRate);

/** The section's start state: a new Entry follows the start rule; a stored one shows what it saved. */
export function startEntryTax(
  stored: StoredTax | null,
  currency: CurrencyInfo | undefined,
  marks: NumberMarks,
): EntryTaxState {
  if (stored === null) return { ...PREFILLED_TAX, pick: { kind: 'start', origin: 'plain' } };
  const pick = storedPick(stored, marks);
  return {
    pick,
    handText:
      stored.taxAmount !== null &&
      (stored.taxIsManual || pick.kind === 'hand-only' || offRate(stored))
        ? formatAmount(stored.taxAmount, currency ?? currencyInfoFor(stored.currency), marks)
        : null,
    amountChanged: false,
    touched: false,
    stored,
  };
}

/** Taps a rate, "No tax" or "Custom %": the typed tax goes (O7) and the pick is pinned. */
export const withPick = (state: EntryTaxState, pick: TaxPick): EntryTaxState => ({
  ...state,
  pick,
  handText: null,
  amountChanged: false,
  touched: true,
});

/** Types a tax; `pick` is the resolved pick, so a start pick becomes its rate. */
export const withHandText = (state: EntryTaxState, pick: TaxPick, text: string): EntryTaxState => ({
  ...state,
  pick,
  handText: text,
  amountChanged: false,
  touched: true,
});

/** Goes back to the calculated tax; `pick` is the resolved pick. */
export const withCalculated = (state: EntryTaxState, pick: TaxPick): EntryTaxState => ({
  ...state,
  pick,
  handText: null,
  amountChanged: false,
  touched: true,
});

/** The amount changed: only a typed tax is flagged for the person to check. */
export const withAmountChanged = (state: EntryTaxState): EntryTaxState =>
  state.handText === null ? state : { ...state, amountChanged: true };

/** Two rate snapshots are the same rate: id, label and rate all equal. */
export const sameSnapshot = (a: TaxRateSnapshot, b: TaxRateSnapshot): boolean =>
  a.rateId === b.rateId && a.label === b.label && a.rate === b.rate;

function samePick(a: TaxPick, b: TaxPick): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'start' && b.kind === 'start') return a.origin === b.origin;
  if (a.kind === 'rate' && b.kind === 'rate') return sameSnapshot(a.rate, b.rate);
  if (a.kind === 'custom' && b.kind === 'custom') return a.rateText === b.rateText;
  return true;
}

/** Same pick and same typed tax (for the editor's unsaved-changes check). */
export const sameEntryTax = (a: EntryTaxState, b: EntryTaxState): boolean =>
  samePick(a.pick, b.pick) && a.handText === b.handText;
