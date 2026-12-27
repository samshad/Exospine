import {
  type AmountBasis,
  type CategoryKind,
  type Entry,
  type MinorUnits,
  preTaxAmount,
  signedAmount,
  signedEntryTax,
  type TaxSide,
  taxSideOf,
} from '@/domain';

/** The tax figures of one ledger line (stories 150, 151). */
export interface LedgerTaxFigures {
  /** Null for an Entry with no tax. */
  readonly tax: { readonly side: TaxSide; readonly amount: number } | null;
  /**
   * The line's share of the net before tax, unsigned like the Entry's amount (`shownAmount` signs
   * it): the full amount with no tax; null when the tax is above the amount.
   */
  readonly preTax: MinorUnits | null;
}

export function ledgerTaxFigures(
  entry: Entry,
  categoryKind: CategoryKind | null,
  financedStart = false,
): LedgerTaxFigures {
  const tax = signedEntryTax(entry, categoryKind, financedStart);
  // A financed start counts 0 in full, so before tax it lowers the cost by its tax (ADR 0056): as
  // money in, its share of the net is that tax, shown with a plus.
  if (financedStart && tax !== null) {
    return { tax: { side: 'paid', amount: tax }, preTax: tax as MinorUnits };
  }
  const stored = tax === null ? null : entry.taxAmount;
  const preTax = preTaxAmount(entry.amount, stored ?? (0 as MinorUnits));
  return {
    tax: tax === null ? null : { side: taxSideOf(categoryKind), amount: tax },
    preTax: preTax.ok ? preTax.value : null,
  };
}

/**
 * An amount of a line as it is shown: signed by the Entry's Direction with a plus on money in, or
 * unsigned on a paired Transfer.
 */
export function shownAmount(
  line: { readonly entry: Entry; readonly pair: object | null },
  amount: MinorUnits,
): { value: number; plusSign: boolean } {
  const { entry, pair } = line;
  return pair === null
    ? {
        value: signedAmount({ amount, currency: entry.currency }, entry.direction).amount,
        plusSign: true,
      }
    : { value: amount, plusSign: false };
}

/**
 * The Entry a card draws: in Pre-tax a taxed one shows its amount before tax and no equivalent. For
 * drawing only; a press, the totals and the CSV take the real Entry.
 */
export function cardEntry(
  row: LedgerTaxFigures & { readonly entry: Entry },
  basis: AmountBasis,
): Entry {
  if (basis !== 'pre-tax' || row.tax === null || row.preTax === null) return row.entry;
  return { ...row.entry, amount: row.preTax, equivalentAmount: null, equivalentCurrency: null };
}
