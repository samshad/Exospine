import { type BulkWriteSkip, nothingChangedText, withSkipLines } from '@/domain';

const plural = (count: number, one: string, many: string) =>
  count === 1 ? `1 ${one}` : `${String(count)} ${many}`;

/** "Deleted 3 entries and 1 transfer (both sides)." then the skip sentences (D1). */
export function bulkDeletedText(
  done: { entries: number; transfers: number },
  skipped: readonly BulkWriteSkip[],
): string {
  const parts = [
    ...(done.entries > 0 ? [plural(done.entries, 'entry', 'entries')] : []),
    ...(done.transfers > 0
      ? [`${plural(done.transfers, 'transfer', 'transfers')} (both sides)`]
      : []),
  ];
  return withSkipLines(`Deleted ${parts.join(' and ')}.`, skipped);
}

/**
 * Delete's nothing-eligible text (ADR 0019, Q4), for skipped closed Account rows. Delete also skips
 * a waiting Installment, as a loan entry.
 */
export const NOTHING_DELETED_TEXT = 'Nothing deleted. Closed accounts are read-only history.';

/**
 * Nothing was deleted: the ADR 0019 line when closed Account rows were skipped, else (every row
 * already gone) "Nothing changed." per D16.
 */
export function nothingDeletedText(skipped: readonly BulkWriteSkip[]): string {
  return skipped.some((s) => s.reason === 'closed')
    ? NOTHING_DELETED_TEXT
    : nothingChangedText(skipped);
}

/** The bulk delete write failed (plan B's editor Delete precedent; not in D16). */
export const bulkDeleteFailedText = 'Could not delete the selected entries.';

/** "Removed 3 entries from this budget." then the skip sentences (03 line 649). */
export function budgetRemovedText(count: number, skipped: readonly BulkWriteSkip[]): string {
  return withSkipLines(`Removed ${plural(count, 'entry', 'entries')} from this budget.`, skipped);
}

/** The bulk remove write was refused (ADR 0024; owner item 5). */
export const BULK_REMOVE_BUDGET_FAILED_TEXT =
  "Couldn't remove the entries from this budget. Nothing was changed.";
