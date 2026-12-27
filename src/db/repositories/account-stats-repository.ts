import {
  type AccountFirstCount,
  type AccountId,
  type CivilDate,
  type Entry,
  type Period,
  parseAccountId,
  parseCivilDate,
  type TotalAmount,
  type UsageCounts,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { ENTRY_SELECT } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { placeholders, POSTED, readSafeSum, safeSum, type SqlFragment } from './sql-fragment';
import { countDeletedNonEntries, countUsage } from './usage-repository';

/** What the Accounts screens show for one Account. */
export interface AccountSummary {
  /** Posted Entries only: Inflow adds, Outflow subtracts. */
  readonly balance: TotalAmount;
  /** Every Entry on the Account, any status or kind, Transfer halves included. */
  readonly entryCount: number;
}

const SIGNED_POSTED = `CASE WHEN ${POSTED}
  THEN (CASE WHEN direction = 'inflow' THEN amount ELSE -amount END) ELSE 0 END`;

/** The Posted Entries of one Account; takes its id. */
const FROM_POSTED_OF_ACCOUNT = `FROM entries WHERE account_id = ? AND ${POSTED}`;

export async function listAccountSummaries(
  client: ReadClient,
): Promise<Map<AccountId, AccountSummary>> {
  const rows = await client.query<{
    account_id: string;
    balance: number | null;
    balance_too_large: number;
    entry_count: number;
  }>(
    `SELECT account_id, ${safeSum(SIGNED_POSTED, 'balance')}, COUNT(*) AS entry_count
     FROM entries WHERE account_id IS NOT NULL GROUP BY account_id`,
  );
  const summaries = new Map<AccountId, AccountSummary>();
  for (const row of rows) {
    const id = parseAccountId(row.account_id);
    if (id.ok) {
      summaries.set(id.value, {
        balance: readSafeSum(row.balance, row.balance_too_large),
        entryCount: row.entry_count,
      });
    }
  }
  return summaries;
}

/**
 * One row with the Account's balance as a `safeSum` pair (`balance`, `balance_too_large`): its
 * Posted Entries on or before `date`, or all of them for null.
 */
export function accountBalanceSql(id: AccountId | null, date: CivilDate | null): SqlFragment {
  const sql = `SELECT ${safeSum(SIGNED_POSTED, 'balance')} ${FROM_POSTED_OF_ACCOUNT}`;
  return date === null
    ? { sql, params: [id] }
    : { sql: `${sql} AND occurred_on <= ?`, params: [id, date] };
}

/** The Account's balance at the end of `date`: Posted Entries on or before it. */
export async function getAccountBalanceOn(
  client: ReadClient,
  id: AccountId,
  date: CivilDate,
): Promise<TotalAmount> {
  const { sql, params } = accountBalanceSql(id, date);
  const rows = await client.query<{ balance: number | null; balance_too_large: number }>(sql, [
    ...params,
  ]);
  return readSafeSum(rows[0]?.balance ?? null, rows[0]?.balance_too_large ?? null);
}

/**
 * The Account's first counted day, today or earlier, and the signed sum of its Posted Balance
 * Corrections on it; null with none.
 */
export async function getAccountFirstCount(
  client: ReadClient,
  id: AccountId,
  today: CivilDate,
): Promise<AccountFirstCount | null> {
  const rows = await client.query<{
    occurred_on: string;
    amount: number | null;
    amount_too_large: number;
  }>(
    `SELECT occurred_on, ${safeSum(SIGNED_POSTED, 'amount')} ${FROM_POSTED_OF_ACCOUNT}
     AND kind = 'balance-correction' AND occurred_on <= ?
     GROUP BY occurred_on ORDER BY occurred_on LIMIT 1`,
    [id, today],
  );
  const [row] = rows;
  if (row === undefined) return null;
  const on = parseCivilDate(row.occurred_on);
  return on.ok ? { on: on.value, amount: readSafeSum(row.amount, row.amount_too_large) } : null;
}

/** One Account's Posted Entries inside the period (all of them for All time). */
export async function listAccountPeriodEntries(
  client: ReadClient,
  id: AccountId,
  period: Period,
): Promise<Entry[]> {
  const sql = `SELECT ${ENTRY_SELECT} ${FROM_POSTED_OF_ACCOUNT}`;
  const rows =
    period.kind === 'all-time'
      ? await client.query<EntryRow>(sql, [id])
      : await client.query<EntryRow>(`${sql} AND occurred_on BETWEEN ? AND ?`, [
          id,
          period.from,
          period.to,
        ]);
  return rows.flatMap((row) => rowToEntry(row) ?? []);
}

/**
 * What uses one Account (03 §2.4.4): live Entries, Budgets and Loans, and Recently Deleted items, with
 * deleted Budgets, Goals and Loans counted as deleted items and every other one as a deleted entry.
 */
export async function getAccountUsage(client: ReadClient, id: AccountId): Promise<UsageCounts> {
  const ref = { accountId: id };
  const [{ entries, budgets, loans, deletedItems }, deletedNonEntries] = await Promise.all([
    countUsage(client, ref),
    countDeletedNonEntries(client, ref),
  ]);
  return {
    entries,
    budgets,
    loans,
    deletedEntries: deletedItems - deletedNonEntries,
    deletedItems: deletedNonEntries,
  };
}

/** Maps each Transfer group on `accountId` to the other Account's id. */
export async function listAccountTransferPartnerIds(
  client: ReadClient,
  accountId: AccountId,
  groups: readonly string[],
): Promise<Map<string, AccountId>> {
  const map = new Map<string, AccountId>();
  if (groups.length === 0) return map;
  const rows = await client.query<{ transfer_group: string; account_id: string }>(
    `SELECT transfer_group, account_id FROM entries
     WHERE transfer_group IN (${placeholders(groups.length)}) AND account_id <> ?`,
    [...groups, accountId],
  );
  for (const row of rows) {
    const partnerId = parseAccountId(row.account_id);
    if (partnerId.ok) map.set(row.transfer_group, partnerId.value);
  }
  return map;
}

/**
 * The one definition of "Transfers between two Accounts": the group of every Transfer with one
 * half on the first Account and one on the second. Params: `[sourceId, targetId]`. The merge
 * and the confirm count both use it.
 */
export const TRANSFER_GROUPS_BETWEEN =
  "SELECT a.transfer_group FROM entries a JOIN entries b ON a.transfer_group = b.transfer_group WHERE a.kind = 'transfer' AND b.kind = 'transfer' AND a.transfer_group IS NOT NULL AND a.account_id = ? AND b.account_id = ?";

/** Count of distinct live Transfer groups with one half on `sourceId` and one on `targetId`. */
export async function countTransfersBetweenAccounts(
  client: ReadClient,
  sourceId: AccountId,
  targetId: AccountId,
): Promise<number> {
  const rows = await client.query<{ n: number }>(
    `SELECT COUNT(DISTINCT transfer_group) AS n FROM (${TRANSFER_GROUPS_BETWEEN})`,
    [sourceId, targetId],
  );
  return rows[0]?.n ?? 0;
}
