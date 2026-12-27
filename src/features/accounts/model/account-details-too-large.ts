import {
  type AccountPeriodTotals,
  anyTooLarge,
  type BreakdownRow,
  type TotalAmount,
} from '@/domain';

import type { AccountDayGroup } from './account-details-entries';

/** True when any amount Account details shows is too large: balance, period totals, Category breakdown or a day's Net. */
export function accountDetailsTooLarge(shown: {
  balance: TotalAmount;
  totals: AccountPeriodTotals | null;
  rows: readonly BreakdownRow[] | null;
  dayGroups: readonly AccountDayGroup[] | null;
}): boolean {
  const { balance, totals, rows, dayGroups } = shown;
  return anyTooLarge([
    balance,
    ...(totals === null
      ? []
      : [totals.income, totals.expense, totals.net, totals.correctionsIn, totals.correctionsOut]),
    ...(totals?.tax ?? []).map((part) => part.value),
    ...(rows ?? []).map((row) => row.amount),
    ...(dayGroups ?? []).map((group) => group.net),
  ]);
}
