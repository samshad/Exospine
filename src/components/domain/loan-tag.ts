import {
  BALANCE_CORRECTION_TITLE,
  type CategoryKind,
  isLoanKind,
  isRefund,
  toCountableEntry,
  type Entry,
} from '@/domain';
import { LOAN_KIND_TEXT } from '@/shared/lib/loan-text';
import { taxSettlementName } from '@/shared/lib/tax-settlement-text';

import { TYPE_LABELS } from './entry-filter/filter-chips';

/**
 * The row tag of a loan Entry ("Loan", "Loan payment", "Forgiven") or of a tax payment or refund;
 * null on any other Entry. Every list builds its tag here.
 */
export function loanTagLabel(entry: Pick<Entry, 'kind' | 'direction'>): string | null {
  if (entry.kind === 'tax-settlement') return taxSettlementName(entry.direction);
  return isLoanKind(entry.kind) ? LOAN_KIND_TEXT[entry.kind] : null;
}

/** The tag of any Entry row: "Transfer", "Balance correction", else `loanTagLabel`. */
export function entryTagLabel(entry: Pick<Entry, 'kind' | 'direction'>): string | null {
  if (entry.kind === 'transfer') return TYPE_LABELS.transfer;
  if (entry.kind === 'balance-correction') return BALANCE_CORRECTION_TITLE;
  return loanTagLabel(entry);
}

/** The tag of a report's list row: "Sales refund" or "Purchase refund" for a Refund by its Side, else `entryTagLabel`. */
export function refundTagLabel(entry: Entry, categoryKind: CategoryKind | null): string | null {
  if (isRefund(toCountableEntry(entry, categoryKind))) {
    return categoryKind === 'income' ? 'Sales refund' : 'Purchase refund';
  }
  return entryTagLabel(entry);
}
