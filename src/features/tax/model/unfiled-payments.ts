/** The tax payments that belong to no filed period (#706). */
import {
  addToSum,
  type CurrencyCode,
  type CurrencyTotal,
  isTooLarge,
  type RunningSum,
  type TaxFiling,
  type TaxFilingId,
  totalFromSum,
} from '@/domain';

type Paid = ReadonlyMap<
  TaxFilingId | null,
  readonly { readonly currency: CurrencyCode; readonly paid: CurrencyTotal['amount'] }[]
>;

/**
 * What was paid under no live filing, per currency in code order: the "Paid" of each filing that is
 * gone, and the payments of the rows with no filing, whose refunds are a sum apart. One at zero or
 * below is left out, so that a refund never hides a payment.
 */
export function unfiledPaid(
  paid: Paid,
  filings: readonly Pick<TaxFiling, 'id'>[],
): CurrencyTotal[] {
  const live = new Set<TaxFilingId | null>(filings.map((filing) => filing.id));
  const sums = new Map<CurrencyCode, RunningSum>();
  for (const [id, list] of paid) {
    if (live.has(id)) continue;
    for (const { currency, paid: amount } of list) {
      if (!isTooLarge(amount) && amount <= 0) continue;
      sums.set(currency, addToSum(sums.get(currency) ?? 0n, amount));
    }
  }
  return [...sums]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([currency, sum]) => ({ currency, amount: totalFromSum(sum) }));
}
