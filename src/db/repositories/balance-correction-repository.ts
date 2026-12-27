import type { Entry, TotalAmount } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { accountBalanceSql } from './account-stats-repository';
import { insertEntryWhenStatement } from './entries-repository';
import { entryLanded, notDeleted } from './loan-guards';
import { accountOpen } from './restore-guards';
import { readSafeSum, type SqlFragment, wherePart } from './sql-fragment';

/**
 * The Account still has the Currency of the correction, and its Book is there and not archived:
 * the row is new, so `isBookRefused` in domain refuses every archived Book.
 */
const currencyAndBookStand = ({ accountId, currency, bookId }: Entry): SqlFragment =>
  wherePart(
    {
      sql: 'EXISTS (SELECT 1 FROM accounts WHERE id = ? AND currency = ?)',
      params: [accountId, currency],
    },
    {
      sql: 'EXISTS (SELECT 1 FROM books WHERE id = ? AND is_archived = 0)',
      params: [bookId],
    },
  );

/** The Account's balance on the date of the correction is `seen`; a too-large one never is. */
function balanceIs({ accountId, occurredOn }: Entry, seen: number): SqlFragment {
  const { sql, params } = accountBalanceSql(accountId, occurredOn);
  return {
    sql: `SELECT COALESCE(balance_too_large, 0) = 0 AND COALESCE(balance, 0) = ? FROM (${sql})`,
    params: [seen, ...params],
  };
}

/**
 * Writes a Balance Correction only while the balance it was worked out from is still the stored
 * one, its Account is open and its Currency and Book still stand. Sent again after it was written,
 * it changes nothing, also when the person deleted it since. `also` holds it back further.
 */
export const correctBalanceStatement = (
  entry: Entry,
  seen: number,
  also: SqlFragment | null = null,
): Statement =>
  insertEntryWhenStatement(
    entry,
    wherePart(
      accountOpen(entry.accountId),
      currencyAndBookStand(entry),
      balanceIs(entry, seen),
      notDeleted(entry),
      also,
    ),
  );

/** What a Balance Correction came to. Only `saved` was written. */
export type CorrectionResult =
  /** `balance`: the Account's whole stored balance now, as the Accounts screens show it. */
  | { readonly kind: 'saved'; readonly balance: TotalAmount }
  /** `balance`: the stored balance on the date of the correction, to count against again. */
  | { readonly kind: 'balance-changed'; readonly balance: TotalAmount }
  /** The Account was closed or deleted meanwhile. */
  | { readonly kind: 'account-unavailable' }
  /** The Account has another Currency, or the Book of the correction was deleted or archived. */
  | { readonly kind: 'account-changed' }
  /** "Keep balance" only (#702): what was asked was answered, counted anew or went away. */
  | { readonly kind: 'question-gone' };

/**
 * After the write of a correction: what it came to, from one read. Whether its row is there, or
 * was, comes first: a correction that was written has itself changed the balance.
 */
export async function readCorrection(client: ReadClient, entry: Entry): Promise<CorrectionResult> {
  const landed = entryLanded(entry.id);
  const open = accountOpen(entry.accountId);
  const stands = currencyAndBookStand(entry);
  const onDate = accountBalanceSql(entry.accountId, entry.occurredOn);
  const whole = accountBalanceSql(entry.accountId, null);
  const [row] = await client.query<{
    landed: number;
    open: number;
    stands: number;
    on_date: number | null;
    on_date_too_large: number | null;
    whole: number | null;
    whole_too_large: number | null;
  }>(
    `SELECT (${landed.sql}) AS landed, ${open.sql} AS open, (${stands.sql}) AS stands,
       d.balance AS on_date, d.balance_too_large AS on_date_too_large,
       w.balance AS whole, w.balance_too_large AS whole_too_large
     FROM (${onDate.sql}) d CROSS JOIN (${whole.sql}) w`,
    [...landed.params, ...open.params, ...stands.params, ...onDate.params, ...whole.params],
  );
  if (row === undefined) throw new Error('The check of a correction gave no row');
  if (row.landed === 1) {
    return { kind: 'saved', balance: readSafeSum(row.whole, row.whole_too_large) };
  }
  if (row.open !== 1) return { kind: 'account-unavailable' };
  if (row.stands !== 1) return { kind: 'account-changed' };
  return { kind: 'balance-changed', balance: readSafeSum(row.on_date, row.on_date_too_large) };
}
