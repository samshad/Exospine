import { compareCurrencyCodes, type CurrencyCode } from '../money/currency-code';
import {
  addToSum,
  type CurrencyTotal,
  type RunningSum,
  type TotalAmount,
  totalFromSum,
} from '../money/total-amount';
import type { Account, AccountId } from './account';

/**
 * One total per currency; Closed Accounts are left out (ADR 0015). A too-large part or an
 * overflowing sum is too large for that currency.
 */
export function balanceTotalsByCurrency(
  accounts: readonly Account[],
  balances: ReadonlyMap<AccountId, TotalAmount>,
): CurrencyTotal[] {
  const sums = new Map<CurrencyCode, RunningSum>();
  for (const a of accounts) {
    if (a.isClosed) continue;
    const balance = balances.get(a.id) ?? 0;
    sums.set(a.currency, addToSum(sums.get(a.currency) ?? 0n, balance));
  }
  return [...sums]
    .map(([currency, sum]) => ({
      currency,
      amount: totalFromSum(sum),
    }))
    .sort((a, b) => compareCurrencyCodes(a.currency, b.currency));
}
