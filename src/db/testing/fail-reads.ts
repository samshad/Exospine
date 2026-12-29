import type { ReadClient } from '../client/db-client';

/** SQL only `paymentLanded` sends: the check after a payment's write. */
export const PAYMENT_CHECK =
  "OR EXISTS (SELECT 1 FROM delete_markers WHERE table_name = 'entries' AND row_id = ? AND deleted_at >= ?) AS n";

/** SQL only `undoLanded` sends: the check after the write of a Loan Undo. */
export const UNDO_CHECK = 'SELECT EXISTS (SELECT 1 FROM delete_markers WHERE id = ?) AS n';

/**
 * From now on `times` reads whose SQL holds `match` fail, after `after` of them went well.
 * Returns how to make every read work again.
 */
export function failReads(client: ReadClient, match: string, times = 1, after = 0): () => void {
  const query = client.query.bind(client);
  let seen = 0;
  client.query = (sql, params) => {
    if (!sql.includes(match)) return query(sql, params);
    seen += 1;
    return seen > after && seen <= after + times
      ? Promise.reject(new Error('read failed'))
      : query(sql, params);
  };
  return () => {
    client.query = query;
  };
}
