import {
  parseTaxRateId,
  type RecentlyDeletedItem,
  type TaxRateRecord,
  taxRateFromThousandths,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { isCount, isFlag, isRecord, isText } from '@/shared/lib/json-guards';
import { BIN_EXISTS } from './recently-deleted-row';
import { TAX_RATE_COLUMNS } from './table-columns';

type TaxRatePayload = Extract<RecentlyDeletedItem['payload'], { type: 'tax-rate' }>;

/** The Tax Rate kept in a bin item's JSON; null when any field is wrong. */
export function taxRateOf(raw: unknown): TaxRateRecord | null {
  if (!isRecord(raw)) return null;
  const id = isText(raw.id) ? parseTaxRateId(raw.id) : null;
  const rate = isCount(raw.rate) ? taxRateFromThousandths(raw.rate) : null;
  if (!id?.ok || !rate?.ok || !isText(raw.name) || !isText(raw.label)) return null;
  if (!isFlag(raw.isDefault) || !isFlag(raw.isArchived) || !isCount(raw.sortOrder)) return null;
  if (!isCount(raw.createdAt) || !isCount(raw.updatedAt)) return null;
  return {
    id: id.value,
    name: raw.name,
    label: raw.label,
    rate: rate.value,
    isDefault: raw.isDefault,
    isArchived: raw.isArchived,
    sortOrder: raw.sortOrder,
    createdAt: utcMillis(raw.createdAt),
    updatedAt: utcMillis(raw.updatedAt),
  };
}

/** Removes the Tax Rate row. */
export function removeTaxRateRowsStatements(payload: TaxRatePayload): Statement[] {
  return [{ sql: 'DELETE FROM tax_rates WHERE id = ?', params: [payload.taxRate.id] }];
}

/**
 * Puts a Tax Rate back, guarded like the Book rows. It is the default only if it was the live
 * default and no live rate is the default now: `restoresAsDefault` in SQL, so the check and
 * the write are one step.
 */
export function reinsertTaxRateRowsStatements(
  payload: TaxRatePayload,
  itemId: string,
  updatedAt: number,
): Statement[] {
  const { taxRate } = payload;
  return [
    {
      sql: `INSERT INTO tax_rates (${TAX_RATE_COLUMNS.join(', ')})
        SELECT ?, ?, ?, ?,
          CASE WHEN ? = 1 AND ? = 0
            AND NOT EXISTS (SELECT 1 FROM tax_rates WHERE is_default = 1 AND is_archived = 0)
            THEN 1 ELSE 0 END,
          ?, ?, ?, ?
        WHERE ${BIN_EXISTS} AND NOT EXISTS (SELECT 1 FROM tax_rates WHERE id = ?)`,
      params: [
        taxRate.id,
        taxRate.name,
        taxRate.label,
        taxRate.rate,
        taxRate.isDefault ? 1 : 0,
        taxRate.isArchived ? 1 : 0,
        taxRate.isArchived ? 1 : 0,
        taxRate.sortOrder,
        taxRate.createdAt,
        updatedAt,
        itemId,
        taxRate.id,
      ],
    },
  ];
}
