import type { CurrencyCode } from '../money/currency-code';
import { signedAmount } from '../money/money';
import { isTooLarge, TOO_LARGE, totalFromBigInt, type TotalAmount } from '../money/total-amount';
import { countedAmount } from './counted-amount';
import type { CountableEntry } from './entry-facts';
import { isRefund, sideOf } from './refund';

/** Which Entries a total includes. 'balance' adds reach only through balanceMovement. */
export type CountingPolicy = 'realized' | 'scheduled' | 'balance';

export interface SideTotals {
  income: TotalAmount;
  expense: TotalAmount;
  net: TotalAmount;
  incomeTax: TotalAmount;
  expenseTax: TotalAmount;
}

export function countsToward(
  entry: Pick<CountableEntry, 'status'>,
  policy: CountingPolicy,
): boolean {
  if (entry.status === 'skipped') return false;
  if (entry.status === 'posted') return true;
  return policy === 'scheduled';
}

interface SideSums {
  income: bigint;
  expense: bigint;
  incomeTax: bigint;
  expenseTax: bigint;
}

/** Back to a number once the exact sum is known to fit; anything else is a programmer error. */
export function toSafeNumber(total: bigint): number {
  const n = Number(total);
  if (!Number.isSafeInteger(n) || BigInt(n) !== total) throw new RangeError('total-out-of-range');
  return n === 0 ? 0 : n;
}

/** Income and Expense per currency. Transfers and Corrections never count; a Refund subtracts. */
export function incomeExpenseTotals(
  entries: readonly CountableEntry[],
  policy: CountingPolicy,
): Map<CurrencyCode, SideTotals> {
  const sums = new Map<CurrencyCode, SideSums>();
  for (const entry of entries) {
    const side = sideOf(entry);
    if (side === null || !countsToward(entry, policy)) continue;
    const sign = isRefund(entry) ? -1n : 1n;
    const sum = sums.get(entry.currency) ?? {
      income: 0n,
      expense: 0n,
      incomeTax: 0n,
      expenseTax: 0n,
    };
    const amount = sign * BigInt(countedAmount(entry));
    const tax = sign * BigInt(entry.tax ?? 0);
    if (side === 'income') {
      sum.income += amount;
      sum.incomeTax += tax;
    } else {
      sum.expense += amount;
      sum.expenseTax += tax;
    }
    sums.set(entry.currency, sum);
  }
  const totals = new Map<CurrencyCode, SideTotals>();
  for (const [currency, sum] of sums) {
    const income = totalFromBigInt(sum.income);
    const expense = totalFromBigInt(sum.expense);
    totals.set(currency, {
      income,
      expense,
      net:
        isTooLarge(income) || isTooLarge(expense)
          ? TOO_LARGE
          : totalFromBigInt(sum.income - sum.expense),
      incomeTax: totalFromBigInt(sum.incomeTax),
      expenseTax: totalFromBigInt(sum.expenseTax),
    });
  }
  return totals;
}

/** What moved each currency's balance: Posted Entries of every kind, inflow plus, outflow minus. */
export function balanceMovement(
  entries: readonly CountableEntry[],
): Map<CurrencyCode, TotalAmount> {
  const sums = new Map<CurrencyCode, bigint>();
  for (const entry of entries) {
    if (entry.status !== 'posted') continue;
    const signed = BigInt(signedAmount(entry, entry.direction).amount);
    sums.set(entry.currency, (sums.get(entry.currency) ?? 0n) + signed);
  }
  const movement = new Map<CurrencyCode, TotalAmount>();
  for (const [currency, sum] of sums) movement.set(currency, totalFromBigInt(sum));
  return movement;
}
