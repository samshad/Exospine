import type { Category } from '../categories/category';
import { incomeExpenseTotals } from '../entries/counting';
import { countableEntries } from '../entries/countable-entries';
import type { Entry } from '../entries/entry';
import { filteredTotals } from '../entries/filter-totals';
import { type SummaryPart, summaryRows } from '../entries/summary-line';
import {
  addTotalAmounts,
  isTooLarge,
  negateTotal,
  TOO_LARGE,
  totalFromBigInt,
  type TotalAmount,
} from '../money/total-amount';

/** What one Account's Entries in a period add up to; corrections stay apart from Income and Expense. A figure past 2^53 − 1 is too large. */
export interface AccountPeriodTotals {
  readonly income: TotalAmount;
  readonly expense: TotalAmount;
  readonly net: TotalAmount;
  readonly correctionsIn: TotalAmount;
  readonly correctionsOut: TotalAmount;
  /** Tax payments and refunds, in none of the figures above; absent with no such row. */
  readonly tax?: readonly SummaryPart[];
}

/** The Posted tax payments and refunds, summed and named as a summary line does. */
function taxParts(entries: readonly Entry[]): readonly SummaryPart[] | null {
  const rows = entries
    .filter((e) => e.kind === 'tax-settlement' && e.status === 'posted')
    .map(({ currency, kind, direction, amount }) => ({
      currency,
      kind,
      direction,
      amount,
      categoryKind: null,
    }));
  return summaryRows(filteredTotals(rows))[0]?.tax ?? null;
}

/** Income, Expense and Net (02 §4.4.17), plus Posted Balance Corrections in and out. */
export function accountPeriodTotals(
  entries: readonly Entry[],
  categories: readonly Category[],
): AccountPeriodTotals {
  const countable = countableEntries(entries, categories);
  let income: TotalAmount = 0;
  let expense: TotalAmount = 0;
  for (const t of incomeExpenseTotals(countable, 'realized').values()) {
    income = addTotalAmounts(income, t.income);
    expense = addTotalAmounts(expense, t.expense);
  }
  let corrIn = 0n;
  let corrOut = 0n;
  for (const e of entries) {
    if (e.kind !== 'balance-correction' || e.status !== 'posted') continue;
    if (e.direction === 'inflow') corrIn += BigInt(e.amount);
    else corrOut += BigInt(e.amount);
  }
  const tax = taxParts(entries);
  return {
    ...(tax === null ? {} : { tax }),
    income,
    expense,
    net:
      isTooLarge(income) || isTooLarge(expense)
        ? TOO_LARGE
        : addTotalAmounts(income, negateTotal(expense)),
    correctionsIn: totalFromBigInt(corrIn),
    correctionsOut: totalFromBigInt(corrOut),
  };
}
