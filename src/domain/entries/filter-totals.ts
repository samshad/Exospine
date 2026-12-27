import type { CategoryId } from '../categories/category';
import type { CivilDate } from '../dates/civil-date';
import type { CurrencyCode } from '../money/currency-code';
import type { MinorUnits } from '../money/money';
import {
  addToSum,
  isTooLarge,
  type RunningSum,
  TOO_LARGE,
  totalFromBigInt,
  totalFromSum,
  type TooLarge,
  type TotalAmount,
} from '../money/total-amount';
import type { CategoryKind, Direction, EntryKind } from './entry-facts';
import { isRefundOf, takesSide } from './refund';

/** One SQL sum over the entries a filter matched, grouped by currency, kind, Category Kind and Direction. */
export interface TotalsGroup {
  readonly currency: CurrencyCode;
  readonly kind: EntryKind;
  readonly categoryKind: CategoryKind | null;
  readonly direction: Direction;
  readonly amount: MinorUnits | TooLarge;
  /** The group's tax amount; absent reads as none. */
  readonly tax?: MinorUnits | TooLarge;
  /** A financed start (`financedStarts`): tax on the expense side, with an amount of 0. */
  readonly purchaseTax?: true;
}

/** A `TotalsGroup` for one day: the sums behind the daily cash-flow view. */
export type DayTotalsGroup = TotalsGroup & { readonly day: CivilDate };

/** A `TotalsGroup` for one month: `month` is the first day of it. */
export type MonthTotalsGroup = TotalsGroup & { readonly month: CivilDate };

/** A month's group split by Category and Subcategory (an Entry keeps its Subcategory in its own column); `count` is its Entries. */
export type CategoryMonthGroup = MonthTotalsGroup & {
  readonly categoryId: CategoryId | null;
  readonly subcategoryId: CategoryId | null;
  readonly count: number;
};

/**
 * The Side a group counts on, and whether it is a Refund there; null for Transfers, Balance
 * Corrections, loan Principal and groups with no Category Kind. A too-large amount is never a Refund.
 */
export function sideOfGroup(
  group: TotalsGroup,
): { readonly side: CategoryKind; readonly refund: boolean } | null {
  if (group.purchaseTax === true) return { side: 'expense', refund: false };
  if (!takesSide(group.kind) || group.categoryKind === null) return null;
  const refund =
    !isTooLarge(group.amount) && isRefundOf(group.categoryKind, group.direction, group.amount);
  return { side: group.categoryKind, refund };
}

/** The summary line for one currency. Corrections are null unless the matches hold a Balance Correction. */
export interface CurrencyTotals {
  readonly currency: CurrencyCode;
  readonly income: TotalAmount;
  readonly expense: TotalAmount;
  readonly net: TotalAmount;
  readonly correctionsIn: TotalAmount | null;
  readonly correctionsOut: TotalAmount | null;
  /** Money paid to the tax office, in none of the figures above; absent with no such row. */
  readonly taxPayments?: TotalAmount;
  /** Money back from the tax office; absent with no such row, and never netted with payments. */
  readonly taxRefunds?: TotalAmount;
  /** The currency holds only such rows, so it has no Income, Expense or Net to show. */
  readonly taxOnly?: true;
}

type Part = RunningSum;

/** One currency's running sums: each Side's amount and tax, and the Corrections in and out. */
export interface CurrencySums {
  income: Part;
  expense: Part;
  incomeTax: Part;
  expenseTax: Part;
  correctionsIn: Part;
  correctionsOut: Part;
  hasCorrections: boolean;
}

/**
 * The one loop behind every totals read: sums per currency in the order they first count, a Refund
 * subtracting its amount and its tax from its Side, Transfers left out, Corrections kept apart.
 * A group with no `tax` has none. A currency is here only when a group in it has a Side or is a
 * Balance Correction, so none shows as a row of zeros for money that counts nowhere.
 */
export function currencySums(
  groups: readonly TotalsGroup[],
): ReadonlyMap<CurrencyCode, CurrencySums> {
  const sums = new Map<CurrencyCode, CurrencySums>();
  for (const group of groups) {
    const counted = sideOfGroup(group);
    if (counted === null && group.kind !== 'balance-correction') continue;
    const sum = sums.get(group.currency) ?? {
      income: 0n,
      expense: 0n,
      incomeTax: 0n,
      expenseTax: 0n,
      correctionsIn: 0n,
      correctionsOut: 0n,
      hasCorrections: false,
    };
    const inflow = group.direction === 'inflow';
    if (group.kind === 'balance-correction') {
      sum.hasCorrections = true;
      if (inflow) sum.correctionsIn = addToSum(sum.correctionsIn, group.amount, false);
      else sum.correctionsOut = addToSum(sum.correctionsOut, group.amount, false);
    } else {
      // A Refund nets off its Side; a too-large group is too large whatever its sign.
      const tax = group.tax ?? 0;
      if (counted?.side === 'income') {
        sum.income = addToSum(sum.income, group.amount, counted.refund);
        sum.incomeTax = addToSum(sum.incomeTax, tax, counted.refund);
      } else if (counted?.side === 'expense') {
        sum.expense = addToSum(sum.expense, group.amount, counted.refund);
        sum.expenseTax = addToSum(sum.expenseTax, tax, counted.refund);
      }
    }
    sums.set(group.currency, sum);
  }
  return sums;
}

/** One currency's line from its two Sides' sums, which the basis chooses. */
function totalsRow(
  currency: CurrencyCode,
  sum: CurrencySums,
  income: Part,
  expense: Part,
): CurrencyTotals {
  return {
    currency,
    income: totalFromSum(income),
    expense: totalFromSum(expense),
    net:
      income === TOO_LARGE || expense === TOO_LARGE ? TOO_LARGE : totalFromBigInt(income - expense),
    correctionsIn: sum.hasCorrections ? totalFromSum(sum.correctionsIn) : null,
    correctionsOut: sum.hasCorrections ? totalFromSum(sum.correctionsOut) : null,
  };
}

/**
 * Balance Corrections, tax payments and tax refunds never count as cash flow, so they are dropped
 * before such a total.
 */
export function countedGroups<T extends TotalsGroup>(groups: readonly T[]): T[] {
  return groups.filter(
    (group) => group.kind !== 'balance-correction' && group.kind !== 'tax-settlement',
  );
}

/** One currency's payments to the tax office and refunds from it; null with no such row. */
interface TaxSums {
  payments: Part | null;
  refunds: Part | null;
}

/** The rows with their tax payments and refunds; a currency with nothing else comes last. */
function withTaxSettlements(
  rows: readonly CurrencyTotals[],
  groups: readonly TotalsGroup[],
): CurrencyTotals[] {
  const sums = new Map<CurrencyCode, TaxSums>();
  for (const { kind, currency, direction, amount } of groups) {
    if (kind !== 'tax-settlement') continue;
    const sum = sums.get(currency) ?? { payments: null, refunds: null };
    const key = direction === 'outflow' ? 'payments' : 'refunds';
    sum[key] = addToSum(sum[key] ?? 0n, amount, false);
    sums.set(currency, sum);
  }
  const fieldsOf = ({ payments, refunds }: TaxSums) => ({
    ...(payments === null ? {} : { taxPayments: totalFromSum(payments) }),
    ...(refunds === null ? {} : { taxRefunds: totalFromSum(refunds) }),
  });
  const counted = rows.map((row) => {
    const sum = sums.get(row.currency);
    sums.delete(row.currency);
    return sum === undefined ? row : { ...row, ...fieldsOf(sum) };
  });
  const alone = [...sums].map(([currency, sum]): CurrencyTotals => ({
    currency,
    income: 0,
    expense: 0,
    net: 0,
    correctionsIn: null,
    correctionsOut: null,
    taxOnly: true,
    ...fieldsOf(sum),
  }));
  return [...counted, ...alone];
}

/**
 * Income, Expense and Net per currency (02 §4.4.17): a Refund nets off its Side, Transfers are left out,
 * and Balance Corrections show only as Corrections in / out, only when the groups hold some (Q19).
 * Currencies come back in the order they first count.
 */
export function filteredTotals(groups: readonly TotalsGroup[]): CurrencyTotals[] {
  // In full a financed start counts nothing, so it adds no line of zeros either.
  const counted = groups.filter((group) => group.purchaseTax !== true);
  const rows = [...currencySums(counted)].map(([currency, sum]) =>
    totalsRow(currency, sum, sum.income, sum.expense),
  );
  return withTaxSettlements(rows, groups);
}

/** Whether totals count the amounts in full or before the tax inside them. */
export type AmountBasis = 'full' | 'pre-tax';

/** A Side before tax; too large when its amount sum or its tax sum is. */
function lessTax(amount: Part, tax: Part): Part {
  const taxTotal = totalFromSum(tax);
  return totalFromSum(amount) === TOO_LARGE ? TOO_LARGE : addToSum(amount, taxTotal, true);
}

/** `filteredTotals` with each Side less its stored tax; Corrections are unchanged. */
export function preTaxTotals(groups: readonly TotalsGroup[]): CurrencyTotals[] {
  const rows = [...currencySums(groups)].map(([currency, sum]) =>
    totalsRow(
      currency,
      sum,
      lessTax(sum.income, sum.incomeTax),
      lessTax(sum.expense, sum.expenseTax),
    ),
  );
  return withTaxSettlements(rows, groups);
}
