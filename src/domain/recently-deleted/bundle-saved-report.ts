import type { RemovedRow } from './bundle';
import type { BinShape } from './bundle-budget';
import type { ItemPayload } from './item';

/** The Saved Report variant of a delete target. */
export type SavedReportDeleteTarget = Extract<ItemPayload, { type: 'saved-report' }>;

/** The one row a Saved Report delete removes; its marker is stamped in SQL from the live row. */
export const savedReportRemovedRows = (target: SavedReportDeleteTarget): RemovedRow[] => [
  { table: 'saved_reports', id: target.report.id, updatedAt: 0 },
];

/**
 * The Recently Deleted item of a deleted Saved Report: titled by its name, no amount. It names
 * no Account, Category or Book, so it never shows as "using" one (ADR 0042).
 */
export function describeSavedReport(target: SavedReportDeleteTarget): BinShape {
  return {
    itemType: 'saved-report',
    itemId: target.report.id,
    payload: target,
    title: target.report.name,
    amountMinor: null,
    currency: null,
    entryDate: null,
    accountIds: [],
    categoryIds: [],
    bookIds: [],
  };
}
