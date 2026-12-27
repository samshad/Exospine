import type { Account, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { SET_STAMP } from './sql-fragment';
import { unusedSql } from './usage-repository';

/**
 * Changes only what the editor shows; a used Account keeps its stored currency. A default Book that
 * was deleted or archived since is left empty, as `clearDefaultBookStatement` leaves it: a waiting
 * change is saved after that.
 */
export function updateAccountStatement(account: Account, now: UtcMillis): Statement {
  // No Recently Deleted item has an empty id, so none is left out.
  const unused = unusedSql({ accountId: account.id }, '');
  return {
    sql: `UPDATE accounts SET name = ?, account_type = ?, last4 = ?, colour = ?,
        default_book_id = (SELECT id FROM books WHERE id = ? AND is_archived = 0), ${SET_STAMP},
        currency = CASE WHEN ${unused.sql} THEN ? ELSE currency END
      WHERE id = ?`,
    params: [
      account.name,
      account.type,
      account.last4,
      account.colour,
      account.defaultBookId,
      now,
      ...unused.params,
      account.currency,
      account.id,
    ],
  };
}
