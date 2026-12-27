import { type Entry, toCountableEntry } from '../entries/entry';
import type { CategoryKind } from '../entries/entry-facts';
import { entryHasTax } from '../entries/entry-filter';
import { isRefund } from '../entries/refund';

export type TaxSide = 'paid' | 'collected';

/** Tax on income is collected; on an expense, or with no Category, it is paid. */
export function taxSideOf(categoryKind: CategoryKind | null): TaxSide {
  return categoryKind === 'income' ? 'collected' : 'paid';
}

/**
 * The tax of an Entry, with a minus on a Refund; null when it has none. `financedStart` names the one
 * Loan row that has tax (`financedStarts`).
 */
export function signedEntryTax(
  entry: Entry,
  categoryKind: CategoryKind | null,
  financedStart = false,
): number | null {
  if (financedStart) return entry.taxAmount ?? 0;
  if (!entryHasTax(entry)) return null;
  const tax = entry.taxAmount ?? 0;
  // `0 - tax`, not `-tax`: a Refund at 0% is 0, never -0.
  return isRefund(toCountableEntry(entry, categoryKind)) ? 0 - tax : tax;
}
