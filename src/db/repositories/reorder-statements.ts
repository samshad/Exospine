import type { UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { SET_STAMP } from './sql-fragment';

/** The tables whose rows carry a `sort_order` the user can drag. */
export type ReorderTable = 'accounts' | 'budgets' | 'goals' | 'loans' | 'saved_reports';

/**
 * One update per row whose place changed; `orderedIds` is the new order. A row missing from
 * `current` (gone in another tab) is skipped. One definition for Accounts, Budgets, Goals and Loans.
 */
export function reorderStatements(
  table: ReorderTable,
  current: readonly { readonly id: string; readonly sortOrder: number }[],
  orderedIds: readonly string[],
  now: UtcMillis,
): Statement[] {
  const before = new Map(current.map((row) => [row.id, row.sortOrder]));
  return orderedIds.flatMap((id, index) =>
    before.has(id) && before.get(id) !== index
      ? [
          {
            sql: `UPDATE ${table} SET sort_order = ?, ${SET_STAMP} WHERE id = ?`,
            params: [index, now, id],
          },
        ]
      : [],
  );
}
