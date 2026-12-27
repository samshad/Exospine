/** The "Taxed entries" list of the Tax Report: one row's words and figures, ready to draw. */
import {
  type CategoryKind,
  countedLabel,
  type CurrencyCode,
  type CurrencyInfo,
  ENTRIES_USAGE_LABEL,
  financedPreTax,
  type Entry,
  type EntryId,
  entryDescription,
  formatCivilDate,
  formatCount,
  formatMoneyDisplay,
  hasBusinessBook,
  type FormattingSettings,
  type MinorUnits,
  type NumberMarks,
  preTaxAmount,
  signedEntryTax,
  taxLabelOf,
  taxSideOf,
} from '@/domain';

import { type BreakdownNames, breakdownLabel } from './breakdown-view';
import { taxSideText } from './custom-report-texts';

export const taxedCountText = (count: number, marks: NumberMarks): string =>
  count === 1
    ? countedLabel(count, ENTRIES_USAGE_LABEL)
    : `${formatCount(count, marks)} ${ENTRIES_USAGE_LABEL.plural}`;

export interface TaxedEntryRowData {
  readonly id: EntryId;
  readonly title: string;
  readonly date: string;
  /** Null when there is only Home: no Book to tell apart. */
  readonly book: string | null;
  readonly taxBadge: string;
  readonly refundBadge: string | null;
  /** Null when the tax is above the amount. */
  readonly preTax: string | null;
  readonly taxWord: string;
  readonly tax: string;
}

export interface TaxedEntriesData {
  readonly countText: string;
  readonly rows: readonly TaxedEntryRowData[];
  readonly hasMore: boolean;
  /** The next page could not be read; `onMore` asks for it again. */
  readonly moreFailed: boolean;
  readonly onMore: () => void;
}

export interface TaxedEntryFacts {
  readonly categoryName: string | null;
  readonly categoryKind: CategoryKind | null;
  /** "Sales refund" or "Purchase refund"; null when the Entry is no Refund. */
  readonly refundBadge: string | null;
  readonly names: BreakdownNames;
  readonly settings: FormattingSettings;
  readonly findCurrency: (code: CurrencyCode) => CurrencyInfo;
}

export function taxedEntryRow(entry: Entry, facts: TaxedEntryFacts): TaxedEntryRowData {
  const { categoryName, categoryKind, refundBadge, names, settings, findCurrency } = facts;
  const tax = entry.taxAmount ?? (0 as MinorUnits);
  // The only Loan row this list holds is a financed start (ADR 0056): it counts 0 in full.
  const financed = entry.kind === 'loan-principal';
  const preTax = financed
    ? { ok: true as const, value: financedPreTax(tax) }
    : preTaxAmount(entry.amount, tax);
  const shown = (signed: number): string =>
    formatMoneyDisplay(signed, findCurrency(entry.currency), { settings });
  // A Refund takes money back, so its amount before tax carries a minus; `signedEntryTax` signs the tax.
  const money = (minor: MinorUnits): string => shown(refundBadge === null ? minor : 0 - minor);
  return {
    id: entry.id,
    title: entryDescription(entry, categoryName),
    date: formatCivilDate(entry.occurredOn),
    book: hasBusinessBook(names.books)
      ? breakdownLabel({ kind: 'book', id: entry.bookId }, names)
      : null,
    taxBadge: breakdownLabel(
      { kind: 'tax', hasTax: true, label: taxLabelOf(entry.taxLabel), rate: entry.taxRate },
      names,
    ),
    refundBadge,
    preTax: preTax.ok ? money(preTax.value) : null,
    taxWord: taxSideText(taxSideOf(categoryKind)),
    tax: shown(signedEntryTax(entry, categoryKind, financed) ?? 0),
  };
}
