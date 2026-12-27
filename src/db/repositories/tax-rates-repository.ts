import {
  parseTaxRateId,
  type TaxRateId,
  type TaxRateRecord,
  taxRateFromThousandths,
  type UtcMillis,
  utcMillis,
} from '@/domain';

import type { ReadClient, SqlValue, Statement } from '../client/db-client';
import { placeholders, SET_STAMP, updateRowStatement } from './sql-fragment';
import { TAX_RATE_COLUMNS } from './table-columns';

interface TaxRateRow extends Record<string, SqlValue> {
  id: string;
  name: string;
  label: string;
  rate: number;
  is_default: number;
  is_archived: number;
  sort_order: number;
  created_at: number;
  updated_at: number;
}

/** Every Tax Rate, live and archived; a row whose id or rate does not parse is skipped. */
export async function listTaxRates(client: ReadClient): Promise<TaxRateRecord[]> {
  const rows = await client.query<TaxRateRow>(
    `SELECT ${TAX_RATE_COLUMNS.join(', ')} FROM tax_rates ORDER BY sort_order, name`,
  );
  return rows.flatMap((row): TaxRateRecord[] => {
    const id = parseTaxRateId(row.id);
    const rate = taxRateFromThousandths(row.rate);
    if (!id.ok || !rate.ok) return [];
    return [
      {
        id: id.value,
        name: row.name,
        label: row.label,
        rate: rate.value,
        isDefault: row.is_default === 1,
        isArchived: row.is_archived === 1,
        sortOrder: row.sort_order,
        createdAt: utcMillis(row.created_at),
        updatedAt: utcMillis(row.updated_at),
      },
    ];
  });
}

/** A rate saved as the default takes the mark from every other rate in the same write. */
function clearOtherDefaultsStatements(rate: TaxRateRecord, now: UtcMillis): Statement[] {
  if (!rate.isDefault) return [];
  return [
    {
      sql: `UPDATE tax_rates SET is_default = 0, ${SET_STAMP} WHERE is_default = 1 AND id <> ?`,
      params: [now, rate.id],
    },
  ];
}

/**
 * A write that takes the default away from the rate that holds it clears the mark on every row, so
 * a second leftover mark (from a Backup, or later Sync) cannot take over. "Holds it" is the SQL twin
 * of `defaultTaxRate` (`domain/tax/tax-rate-default.ts`): the live marked rate with the newest
 * `updated_at`, then the greater id. Run it before the write that changes the rate; it ends in a
 * WHERE clause, so `gated` can guard it.
 */
export function dropDefaultStatement(id: TaxRateId, now: UtcMillis): Statement {
  return {
    sql: `UPDATE tax_rates SET is_default = 0, ${SET_STAMP}
      WHERE is_default = 1 AND (
        SELECT id FROM tax_rates WHERE is_default = 1 AND is_archived = 0
        ORDER BY updated_at DESC, id DESC LIMIT 1
      ) = ?`,
    params: [now, id],
  };
}

/** Adds a rate; `now` is its created and updated time. A new rate is never archived. */
export function createTaxRateStatements(rate: TaxRateRecord, now: UtcMillis): Statement[] {
  return [
    ...clearOtherDefaultsStatements(rate, now),
    {
      sql: `INSERT INTO tax_rates (${TAX_RATE_COLUMNS.join(', ')})
        VALUES (${placeholders(TAX_RATE_COLUMNS.length)})`,
      params: [
        rate.id,
        rate.name,
        rate.label,
        rate.rate,
        rate.isDefault ? 1 : 0,
        0,
        rate.sortOrder,
        now,
        now,
      ],
    },
  ];
}

/** Changes the rate itself (Name, Label, rate, default); never an Entry that used it. */
export function updateTaxRateStatements(rate: TaxRateRecord, now: UtcMillis): Statement[] {
  return [
    ...clearOtherDefaultsStatements(rate, now),
    ...(rate.isDefault ? [] : [dropDefaultStatement(rate.id, now)]),
    updateRowStatement(
      'tax_rates',
      ['name', 'label', 'rate', 'is_default'],
      [rate.name, rate.label, rate.rate, rate.isDefault ? 1 : 0],
      rate.id,
      now,
    ),
  ];
}

/** Archives the rate and clears its default mark (every mark, when it held the default). */
export function archiveTaxRateStatements(id: TaxRateId, now: UtcMillis): Statement[] {
  return [
    dropDefaultStatement(id, now),
    {
      sql: `UPDATE tax_rates SET is_archived = 1, is_default = 0, ${SET_STAMP} WHERE id = ?`,
      params: [now, id],
    },
  ];
}

/** Brings an archived rate back; it is never the default (a person sets that on purpose). */
export function unarchiveTaxRateStatement(id: TaxRateId, now: UtcMillis): Statement {
  return {
    sql: `UPDATE tax_rates SET is_archived = 0, is_default = 0, ${SET_STAMP} WHERE id = ?`,
    params: [now, id],
  };
}

/**
 * Undo of an archive: `rate` is the rate as it was before. It comes back and gets its default
 * mark back only while no other live rate took it in the meantime. The rule is `restoresAsDefault`
 * (`domain/tax/tax-rate-default.ts`); it is kept in SQL too so the check and the write stay atomic
 * (the Books `giveBackDefaultBookStatements` pattern).
 */
export function undoArchiveTaxRateStatements(rate: TaxRateRecord, now: UtcMillis): Statement[] {
  return [
    {
      sql: `UPDATE tax_rates SET is_archived = 0,
          is_default = CASE WHEN ? = 1 AND NOT EXISTS (
            SELECT 1 FROM tax_rates other
            WHERE other.is_default = 1 AND other.is_archived = 0 AND other.id <> tax_rates.id
          ) THEN 1 ELSE 0 END,
          ${SET_STAMP}
        WHERE id = ?`,
      params: [rate.isDefault ? 1 : 0, now, rate.id],
    },
  ];
}
