import {
  binItemId,
  buildDeleteBundle,
  checkTaxRateDelete,
  type RecentlyDeletedItem,
  type TaxRateId,
  type TaxRateRecord,
  type TaxRateUsage,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { gated, guardedBundleStatements, rowExists } from './guarded-delete-statements';
import { restoreStatements } from './recently-deleted-restore';
import { joinFragments } from './sql-fragment';
import { dropDefaultStatement } from './tax-rates-repository';
import { countUsage, unusedSql } from './usage-repository';

/** Live Entries with the rate, and Recently Deleted items whose stored Entries name it (expired ones too). */
export async function getTaxRateUsage(client: ReadClient, id: TaxRateId): Promise<TaxRateUsage> {
  const { entries, deletedItems } = await countUsage(client, { taxRateId: id });
  return { entries, deletedItems };
}

/**
 * One batch: the rate moves to Recently Deleted with its Delete Marker (stamped in SQL). It
 * writes nothing when the rate is gone or is now in use.
 */
export function deleteTaxRateStatements(
  rate: TaxRateRecord,
  now: UtcMillis,
  groupId: string,
): Statement[] {
  const guard = joinFragments(
    [
      { sql: 'EXISTS (SELECT 1 FROM tax_rates WHERE id = ?)', params: [rate.id] },
      unusedSql({ taxRateId: rate.id }, binItemId(groupId, rate.id)),
    ],
    ' AND ',
  );
  return guardedBundleStatements(
    buildDeleteBundle([{ type: 'tax-rate', taxRate: rate }], now, groupId),
    guard,
    now,
    [gated(dropDefaultStatement(rate.id, now), guard)],
  );
}

/** What a delete would do now: nothing (gone), refuse with the use, or write these statements. */
export type TaxRateDeletePlan =
  | { readonly kind: 'gone' }
  | { readonly kind: 'refused'; readonly usage: TaxRateUsage }
  | { readonly kind: 'delete'; readonly statements: Statement[]; readonly itemId: string };

/** Reads the rate and its use, runs the domain guard, and builds the guarded write when it allows. */
export async function planTaxRateDelete(
  client: ReadClient,
  rate: TaxRateRecord,
  now: UtcMillis,
  groupId: string,
): Promise<TaxRateDeletePlan> {
  const [usage, live] = await Promise.all([
    getTaxRateUsage(client, rate.id),
    rowExists(client, 'tax_rates', rate.id),
  ]);
  if (!live) return { kind: 'gone' };
  if (!checkTaxRateDelete(usage).ok) return { kind: 'refused', usage };
  return {
    kind: 'delete',
    statements: deleteTaxRateStatements(rate, now, groupId),
    itemId: binItemId(groupId, rate.id),
  };
}

/** Brings the rate back as deleted (the default only while no live rate is the default). */
export const undoDeleteTaxRateStatements = (
  item: RecentlyDeletedItem,
  now: UtcMillis,
): Statement[] => restoreStatements(item, now);
