import type { CurrencyCode, UtcMillis } from '@/domain';
import { SHIPPED_ROWS } from '@/domain/categories/ready-made/shipped-rows';

import type { Statement } from '../client/db-client';
import { createDefaultAccountStatement } from './accounts-repository';
import { setMainCurrencyStatement } from './settings-repository';

/**
 * Two inserts: the main Categories, then their Subcategories. Every row gets the same stamp, which
 * marks it as untouched; a second run changes nothing.
 */
function readyMadeStatements(now: UtcMillis): Statement[] {
  const mains = SHIPPED_ROWS.filter((row) => row.parent_id === null);
  const subs = SHIPPED_ROWS.filter((row) => row.parent_id !== null);
  return [mains, subs].map((rows) => ({
    sql: `INSERT OR IGNORE INTO categories
        (id, name, kind, parent_id, icon, sort_order, created_at, updated_at)
      SELECT value ->> 'id', value ->> 'name', value ->> 'kind', value ->> 'parent_id',
        value ->> 'icon', value ->> 'sort_order', ?, ?
      FROM json_each(?)`,
    params: [now, now, JSON.stringify(rows)],
  }));
}

/**
 * Saves the Main Currency, creates the "Cash" Account and the ready-made
 * Categories, as one all-or-nothing batch.
 */
export function confirmMainCurrencyStatements(code: CurrencyCode, now: UtcMillis): Statement[] {
  return [
    setMainCurrencyStatement(code, now),
    createDefaultAccountStatement(code, now),
    ...readyMadeStatements(now),
  ];
}
