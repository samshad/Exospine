import { type Entry, parseTaxFilingId, type TaxFilingId } from '@/domain';
import { createHeldSaves } from '@/shared/hooks/use-held-saves';
import { isRetryingSave, RetryingSaveError } from '@/shared/lib/retrying-save';

/**
 * Filings with a change of what is paid that is not surely settled (#706): a new payment or refund,
 * an edit, a delete or the Undo of one. Their next window opens with no amount, so a second press
 * does not book the same tax twice. Lifetime: from the press until the write settles; module-level
 * so it outlives the window and the page.
 */
export const heldPayments = createHeldSaves<TaxFilingId>();

/**
 * Holds the filings until `write` has settled and, when the Save Tracker kept it, until `readPaid`
 * has read what is paid: freed sooner, an open window would offer the old amount for a moment.
 */
function hold<T>(
  filingIds: readonly TaxFilingId[],
  write: Promise<T>,
  readPaid: () => Promise<unknown>,
): Promise<T> {
  if (filingIds.length === 0) return write;
  const settledAndRead = write.catch((error: unknown) => {
    if (!isRetryingSave(error)) throw error;
    const read = error.settled.then(async (saved) => {
      await readPaid();
      return saved;
    });
    throw new RetryingSaveError(read, error.whyNot, error.unchecked);
  });
  return heldPayments.hold(filingIds, settledAndRead);
}

/** `hold` for a new payment or refund of one filing. */
export function holdPayment<T>(
  filingId: TaxFilingId,
  write: Promise<T>,
  readPaid: () => Promise<unknown>,
): Promise<T> {
  return hold([filingId], write, readPaid);
}

/** `hold` for stored rows that `write` changes or takes away; rows that pay no tax hold nothing. */
export function holdPaymentsOf<T>(
  rows: readonly Entry[],
  write: Promise<T>,
  readPaid: () => Promise<unknown>,
): Promise<T> {
  const filingIds = rows.flatMap((row) => {
    const filing = row.taxFilingId === null ? null : parseTaxFilingId(row.taxFilingId);
    return filing?.ok === true ? [filing.value] : [];
  });
  return hold([...new Set(filingIds)], write, readPaid);
}
