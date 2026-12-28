import { HOME_BOOK_ID, type Book, type BookId } from '../books/book';
import type { Category, CategoryId } from '../categories/category';
import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import { addTotalAmounts, negateTotal, type TotalAmount } from '../money/total-amount';
import { mainIdOf, type BreakdownTotalsGroup } from '../reports/report-breakdown';
import { reportTotals, zeroTotals, type ReportTotals } from '../reports/report-totals';
import { bySortOrder } from '../sort-order';
import {
  RETURN_ENTRY_KINDS,
  TAXED_ENTRY_KINDS,
  taxBookIds,
  taxLabelOf,
  type TaxBookPick,
} from './tax-return';
import { TAX_WORD } from './tax-rate-texts';

/** One read group of the Tax Report: a Breakdown group with its Entry count. */
export type TaxTotalsGroup = BreakdownTotalsGroup & { readonly count: number };

export interface TaxPeriodFigures {
  readonly taxedIncome: TotalAmount;
  readonly nonTaxedIncome: TotalAmount;
  readonly totalIncome: TotalAmount;
  readonly expensesPreTax: TotalAmount;
  readonly totalExpenses: TotalAmount;
  readonly taxCollected: TotalAmount;
  readonly taxPaid: TotalAmount;
  readonly netTax: TotalAmount;
}

type TaxAmounts = Pick<ReportTotals, 'taxCollected' | 'taxPaid' | 'netTax'>;

export interface TaxPeriodBlock {
  readonly currency: CurrencyCode;
  /** The return side: Business, or Home when Home is picked. */
  readonly figures: TaxPeriodFigures;
  /** Home's tax, while Home is in view; null otherwise. */
  readonly home: Pick<ReportTotals, 'taxCollected' | 'taxPaid'> | null;
  /** One row per tax label; empty unless there are two or more. */
  readonly labels: readonly (TaxAmounts & { readonly label: string })[];
  /** Home's `netTax` is null: it is never filed. */
  readonly books: readonly {
    readonly bookId: BookId;
    readonly count: number;
    readonly taxCollected: TotalAmount;
    readonly taxPaid: TotalAmount;
    readonly netTax: TotalAmount | null;
  }[];
  readonly categories: readonly (Pick<
    TaxPeriodFigures,
    'taxedIncome' | 'nonTaxedIncome' | 'expensesPreTax' | 'taxPaid'
  > & { readonly categoryId: CategoryId | null })[];
  /** Every Entry in view, taxed or not. */
  readonly count: number;
}

const kindIn = (kinds: readonly string[], group: TaxTotalsGroup): boolean =>
  kinds.includes(group.kind);

/**
 * The groups a return counts: its kinds with a Category, no tax on a kind that carries none, and an
 * empty label read as no label. A financed start counts too, with its tax.
 */
export function returnGroups(groups: readonly TaxTotalsGroup[]): TaxTotalsGroup[] {
  return groups
    .filter(
      (g) => g.purchaseTax === true || (kindIn(RETURN_ENTRY_KINDS, g) && g.categoryKind !== null),
    )
    .map((g) =>
      g.purchaseTax === true || kindIn(TAXED_ENTRY_KINDS, g)
        ? { ...g, taxLabel: taxLabelOf(g.taxLabel) }
        : { ...g, tax: 0 as MinorUnits, hasTax: false, taxLabel: null, taxRate: null },
    );
}

/** The one "To pay": a net tax to send, and a Loan with money left to pay. */
export const TO_PAY_TEXT = 'To pay';

export type NetTaxWord = typeof TO_PAY_TEXT | 'To get back' | 'Nothing to pay';

/** Which way a net tax goes; show the amount beside "To get back" with no minus sign. */
export function netTaxWord(net: number): NetTaxWord {
  if (net > 0) return TO_PAY_TEXT;
  return net < 0 ? 'To get back' : 'Nothing to pay';
}

/** The totals of groups that all share `currency`. */
const totalsOf = (currency: CurrencyCode, groups: readonly TaxTotalsGroup[]): ReportTotals =>
  reportTotals(groups)[0] ?? zeroTotals(currency);

const less = (a: TotalAmount, b: TotalAmount): TotalAmount => addTotalAmounts(a, negateTotal(b));

function figuresOf(currency: CurrencyCode, groups: readonly TaxTotalsGroup[]): TaxPeriodFigures {
  const all = totalsOf(currency, groups);
  const taxed = totalsOf(
    currency,
    groups.filter((g) => g.hasTax),
  );
  const untaxed = totalsOf(
    currency,
    groups.filter((g) => !g.hasTax),
  );
  return {
    taxedIncome: less(taxed.income, taxed.taxCollected),
    nonTaxedIncome: untaxed.income,
    totalIncome: all.income,
    expensesPreTax: less(all.expense, all.taxPaid),
    totalExpenses: all.expense,
    taxCollected: all.taxCollected,
    taxPaid: all.taxPaid,
    netTax: all.netTax,
  };
}

function groupedBy<K>(
  groups: readonly TaxTotalsGroup[],
  keyOf: (group: TaxTotalsGroup) => K,
): [K, TaxTotalsGroup[]][] {
  const parts = new Map<K, TaxTotalsGroup[]>();
  for (const group of groups) {
    const key = keyOf(group);
    const part = parts.get(key) ?? [];
    part.push(group);
    parts.set(key, part);
  }
  return [...parts];
}

const countOf = (groups: readonly TaxTotalsGroup[]): number =>
  groups.reduce((total, g) => total + g.count, 0);

function labelRows(
  currency: CurrencyCode,
  business: readonly TaxTotalsGroup[],
): TaxPeriodBlock['labels'] {
  const rows = groupedBy(
    business.filter((g) => g.hasTax),
    (g) => g.taxLabel ?? TAX_WORD,
  ).map(([label, own]) => {
    const { taxCollected, taxPaid, netTax } = totalsOf(currency, own);
    return { label, taxCollected, taxPaid, netTax };
  });
  if (rows.length < 2) return [];
  return rows.sort(
    (a, b) =>
      Number(a.label === TAX_WORD) - Number(b.label === TAX_WORD) || a.label.localeCompare(b.label),
  );
}

/** Active Business Books in view in Book order (archived ones only with Entries), then Home. */
function bookRows(
  currency: CurrencyCode,
  inView: readonly TaxTotalsGroup[],
  ids: readonly BookId[],
  books: readonly Book[],
): TaxPeriodBlock['books'] {
  const row = (bookId: BookId) => {
    const own = inView.filter((g) => g.bookId === bookId);
    const { taxCollected, taxPaid, netTax } = totalsOf(currency, own);
    return { bookId, count: countOf(own), taxCollected, taxPaid, netTax };
  };
  const business = books
    .filter((b) => b.kind === 'business' && ids.includes(b.id))
    .sort(bySortOrder)
    .flatMap((b) => {
      const own = row(b.id);
      return b.isArchived && own.count === 0 ? [] : [own];
    });
  return ids.includes(HOME_BOOK_ID)
    ? [...business, { ...row(HOME_BOOK_ID), netTax: null }]
    : business;
}

/** Per main Category: a group can carry a Category that is now under another one. */
function categoryRows(
  currency: CurrencyCode,
  groups: readonly TaxTotalsGroup[],
  categories: readonly Category[],
): TaxPeriodBlock['categories'] {
  const byId = new Map(categories.map((c) => [c.id, c]));
  return groupedBy(groups, (g) => mainIdOf(g, byId)).map(([categoryId, own]) => {
    const { taxedIncome, nonTaxedIncome, expensesPreTax, taxPaid } = figuresOf(currency, own);
    return { categoryId, taxedIncome, nonTaxedIncome, expensesPreTax, taxPaid };
  });
}

/**
 * The Tax Report's figures, one block per currency in code order, never summed across. Business is
 * split from Home by Book; with All, no Home row sits under the Business figures.
 */
export function taxPeriodTotals(
  groups: readonly TaxTotalsGroup[],
  pick: TaxBookPick,
  books: readonly Book[],
  categories: readonly Category[],
): TaxPeriodBlock[] {
  const ids = taxBookIds(pick, books);
  const counted = returnGroups(groups).filter((g) => ids.includes(g.bookId));
  return groupedBy(counted, (g) => g.currency)
    .sort(([a], [b]) => compareCurrencyCodes(a, b))
    .map(([currency, inView]) => {
      const home = inView.filter((g) => g.bookId === HOME_BOOK_ID);
      const business = inView.filter((g) => g.bookId !== HOME_BOOK_ID);
      const side = pick === 'home' ? home : business;
      const { taxCollected, taxPaid } = totalsOf(currency, home);
      return {
        currency,
        figures: figuresOf(currency, side),
        home: pick === 'all' || pick === 'home' ? { taxCollected, taxPaid } : null,
        labels: labelRows(currency, business),
        books: bookRows(currency, inView, ids, books),
        categories: categoryRows(currency, side, categories),
        count: countOf(inView),
      };
    });
}
