import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import type { TaxRate } from '../tax/tax-rate';

/** Whether an Entry adds to its Account (inflow) or takes from it (outflow). */
export const ENTRY_DIRECTIONS = ['inflow', 'outflow'] as const;
export type Direction = (typeof ENTRY_DIRECTIONS)[number];

/** Whether a Category earns (income) or spends (expense). */
export const CATEGORY_KINDS = ['income', 'expense'] as const;
export type CategoryKind = (typeof CATEGORY_KINDS)[number];

export const ENTRY_STATUSES = ['posted', 'scheduled', 'skipped'] as const;
export type EntryStatus = (typeof ENTRY_STATUSES)[number];

export const ENTRY_KINDS = [
  'standard',
  'transfer',
  'balance-correction',
  'loan-principal',
  'loan-payment',
  'loan-forgiveness',
  'tax-settlement',
] as const;
export type EntryKind = (typeof ENTRY_KINDS)[number];

/** The only kinds that have tax: a Loan Payment counts with 0 tax, whatever a restore stored on it. */
export const TAXED_ENTRY_KINDS = ['standard'] as const satisfies readonly EntryKind[];

/** Whether an Entry has tax: a taxed kind with a rate or an amount set, 0% included. */
export function entryHasTax(e: {
  readonly kind: EntryKind;
  readonly taxRate: TaxRate | null;
  readonly taxAmount: MinorUnits | null;
}): boolean {
  return (
    (TAXED_ENTRY_KINDS as readonly EntryKind[]).includes(e.kind) &&
    (e.taxRate !== null || e.taxAmount !== null)
  );
}

/** The three kinds a Loan writes: its Principal, its payments (and Installments) and its forgiveness. */
export function isLoanKind(
  kind: EntryKind,
): kind is 'loan-principal' | 'loan-payment' | 'loan-forgiveness' {
  return kind === 'loan-principal' || kind === 'loan-payment' || kind === 'loan-forgiveness';
}

/** The facts about one Entry that totals need; nothing else. */
export interface CountableEntry {
  /** The full amount, which moves the balance. */
  readonly amount: MinorUnits;
  /** The interest of a Loan Payment, which `countedAmount` counts in place of `amount`; else null. */
  readonly loanInterestAmount: MinorUnits | null;
  readonly currency: CurrencyCode;
  readonly direction: Direction;
  readonly status: EntryStatus;
  readonly kind: EntryKind;
  readonly categoryKind: CategoryKind | null;
  readonly tax: MinorUnits | null;
}
