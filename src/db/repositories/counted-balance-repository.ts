import {
  type AccountId,
  type CivilDate,
  type CountedNow,
  type CountedQuestion,
  parseAccountId,
  parseCivilDate,
  parseEntryId,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { POSTED, readSafeSum, safeSum, type SqlFragment } from './sql-fragment';

const SIGNED = `CASE WHEN e.direction = 'inflow' THEN e.amount ELSE -e.amount END`;

/** What `listCountedNow` reads, of every Account or of one. */
const countedNowSql = (today: CivilDate, accountId?: AccountId): SqlFragment => ({
  sql: `WITH counts AS (
       SELECT account_id, id, occurred_on FROM (
         SELECT account_id, id, occurred_on, ROW_NUMBER() OVER (
           PARTITION BY account_id ORDER BY occurred_on DESC, created_at DESC, id DESC) AS place
         FROM entries
         WHERE kind = 'balance-correction' AND ${POSTED} AND occurred_on <= ?
           ${accountId === undefined ? '' : 'AND account_id = ?'})
       WHERE place = 1)
     SELECT c.account_id, c.id, c.occurred_on,
       ${safeSum(`CASE WHEN e.occurred_on < c.occurred_on THEN ${SIGNED} ELSE 0 END`, 'before')},
       ${safeSum(SIGNED, 'balance')}
     FROM counts c
     JOIN accounts a ON a.id = c.account_id AND a.is_closed = 0
     JOIN entries e ON e.account_id = c.account_id AND e.occurred_on <= c.occurred_on
       AND e.${POSTED}
     GROUP BY c.account_id
     ORDER BY a.sort_order, a.created_at, a.id`,
  params: accountId === undefined ? [today] : [today, accountId],
});

/**
 * For every open Account that has a count dated `today` or earlier: its latest one (by date, then
 * `created_at`, then id), the sum of Posted Entries before that day and the balance at its end.
 * One statement, so the figures belong to one moment; in Account order. An Account with a row that
 * cannot be read is left out. With `accountId`, only that Account.
 */
export async function listCountedNow(
  client: ReadClient,
  today: CivilDate,
  accountId?: AccountId,
): Promise<CountedNow[]> {
  const { sql, params } = countedNowSql(today, accountId);
  const rows = await client.query<{
    account_id: string;
    id: string;
    occurred_on: string;
    before: number | null;
    before_too_large: number | null;
    balance: number | null;
    balance_too_large: number | null;
  }>(sql, params);
  return rows.flatMap((row) => {
    const accountId = parseAccountId(row.account_id);
    const id = parseEntryId(row.id);
    const date = parseCivilDate(row.occurred_on);
    if (!accountId.ok || !id.ok || !date.ok) return [];
    return [
      {
        accountId: accountId.value,
        id: id.value,
        date: date.value,
        sumBefore: readSafeSum(row.before, row.before_too_large),
        balanceOnDate: readSafeSum(row.balance, row.balance_too_large),
      },
    ];
  });
}

/** The stored watch text is still `text`; null: none is stored. */
export const countedTextIs = (text: string | null): SqlFragment => ({
  sql: `(SELECT value FROM device_preferences WHERE key = 'countedBalances') IS ?`,
  params: [text],
});

/**
 * The stored figures are still those `question` was asked with. Needed besides the text: a newer
 * count, or a change on the counted day, leaves the text as it is until the next read.
 */
export function countedQuestionStands(question: CountedQuestion, today: CivilDate): SqlFragment {
  const { accountId, next, balanceOnDate } = question;
  const now = countedNowSql(today, accountId);
  return {
    sql: `EXISTS (SELECT 1 FROM (${now.sql})
      WHERE id = ? AND occurred_on = ? AND "before" = ? AND balance = ?)`,
    params: [...now.params, next.id, next.date, next.sumBefore, balanceOnDate],
  };
}

/**
 * A merge moves rows before a counted day: both Accounts are watched afresh, without a question.
 * Taken out of the text as it is when the batch runs, so an answer given meanwhile for another
 * Account stays. A broken text is left alone: it reads as no watch.
 */
export const dropCountedWatchesStatement = (source: AccountId, target: AccountId): Statement => ({
  sql: `UPDATE device_preferences SET value = (
      SELECT json_group_object(w.key, json(w.value)) FROM json_each(device_preferences.value) w
      WHERE w.type = 'array' AND w.key NOT IN (?, ?))
    WHERE key = 'countedBalances' AND json_valid(value)`,
  params: [source, target],
});
