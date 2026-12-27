import {
  countedGroups,
  type DateRange,
  type CurrencyCode,
  EMPTY_FILTER,
  filteredTotals,
  filterToSearch,
  formatMonthName,
  mainCurrencyFirst,
  type TotalAmount,
  type TotalsGroup,
} from '@/domain';

/** One currency's line on the cash-flow card. Income and Expense are unsigned; Net is signed. */
export interface CashFlowRow {
  readonly currency: CurrencyCode;
  readonly income: TotalAmount;
  readonly expense: TotalAmount;
  readonly net: TotalAmount;
  readonly incomeTo: string;
  readonly expenseTo: string;
}

/** "December cash flow": the month's name from its first Civil Date. */
export function cashFlowTitle(month: DateRange): string {
  return `${formatMonthName(month.from)} cash flow`;
}

function entriesAddress(
  month: DateRange,
  side: 'income' | 'expense',
  currency: CurrencyCode,
): string {
  const search = filterToSearch({
    ...EMPTY_FILTER,
    from: month.from,
    to: month.to,
    side,
    currencies: [currency],
  });
  return `/entries?${search}`;
}

/**
 * One row per currency with Income, Expense or Net activity: Main Currency first, then A to Z.
 * Balance Corrections are dropped before totalling, so a currency with only corrections or
 * Transfers gets no row.
 */
export function cashFlowRows(
  groups: readonly TotalsGroup[],
  month: DateRange,
  mainCurrency: CurrencyCode | null | undefined,
): CashFlowRow[] {
  const rows = filteredTotals(countedGroups(groups)).map(({ currency, income, expense, net }) => ({
    currency,
    income,
    expense,
    net,
    incomeTo: entriesAddress(month, 'income', currency),
    expenseTo: entriesAddress(month, 'expense', currency),
  }));
  return mainCurrencyFirst(rows, mainCurrency);
}
