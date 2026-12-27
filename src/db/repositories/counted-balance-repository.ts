import {
  type AccountId,
  type CivilDate,
  type CountedNow,
  type CountedQuestion,
  type CountedWatches,
  parseAccountId,
  parseCivilDate,
  parseEntryId,
  writeCountedWatches,
} from '@/domain';

import type { ReadClient, SqlValue, Statement } from '../client/db-client';
import { POSTED, readSafeSum, safeSum, type SqlFragment } from './sql-fragment';

const SIGNED = `CASE WHEN e.direction = 'inflow' THEN e.amount ELSE -e.amount END`;

const sumWhere = (condition: string, alias: string): string =>
  safeSum(`CASE WHEN ${condition} THEN ${SIGNED} ELSE 0 END`, alias);

/**
 * What `listCountedNow` reads, of every Account or of one. With `moved`, also the figures of the
 * remembered day for each count in it that is dated another day now.
 */
function countedNowSql(
  today: CivilDate,
  accountId?: AccountId,
  moved?: CountedWatches,
): SqlFragment {
  const join =
    moved === undefined
      ? ''
      : `LEFT JOIN (SELECT key AS account_id, value ->> 0 AS id, value ->> 1 AS day
           FROM json_each(?)) m
           ON m.account_id = c.account_id AND m.id = c.id AND m.day <> c.occurred_on`;
  const balance = sumWhere('e.occurred_on <= c.occurred_on', 'balance');
  const remembered =
    moved === undefined
      ? balance
      : `${balance}, m.day,
         ${sumWhere('e.occurred_on < m.day AND e.id <> c.id', 'others')},
         ${sumWhere('e.occurred_on <= m.day OR e.id = c.id', 'counted')}`;
  const lastDay = moved === undefined ? 'c.occurred_on' : "MAX(c.occurred_on, COALESCE(m.day, ''))";
  return {
    sql: `WITH counts AS (
       SELECT account_id, id, occurred_on FROM (
         SELECT account_id, id, occurred_on, ROW_NUMBER() OVER (
           PARTITION BY account_id ORDER BY occurred_on DESC, created_at DESC, id DESC) AS place
         FROM entries
         WHERE kind = 'balance-correction' AND ${POSTED} AND occurred_on <= ?
           ${accountId === undefined ? '' : 'AND account_id = ?'})
       WHERE place = 1)
     SELECT c.account_id, c.id, c.occurred_on,
       ${sumWhere('e.occurred_on < c.occurred_on', 'before')},
       ${remembered}
     FROM counts c
     JOIN accounts a ON a.id = c.account_id AND a.is_closed = 0
     ${join}
     JOIN entries e ON e.account_id = c.account_id AND e.occurred_on <= ${lastDay}
       AND e.${POSTED}
     GROUP BY c.account_id
     ORDER BY a.sort_order, a.created_at, a.id`,
    params: [
      today,
      ...(accountId === undefined ? [] : [accountId]),
      ...(moved === undefined ? [] : [writeCountedWatches(moved)]),
    ],
  };
}

interface CountedRow extends Record<string, SqlValue> {
  readonly account_id: string;
  readonly id: string;
  readonly occurred_on: string;
  readonly before: number | null;
  readonly before_too_large: number | null;
  readonly balance: number | null;
  readonly balance_too_large: number | null;
  /** The five below are read with `moved` only; `day` is null for a count that did not move. */
  readonly day: string | null;
  readonly others: number | null;
  readonly others_too_large: number | null;
  readonly counted: number | null;
  readonly counted_too_large: number | null;
}

function rememberedDay(row: CountedRow): CountedNow['remembered'] {
  const date = parseCivilDate(row.day ?? '');
  if (!date.ok) return undefined;
  return {
    date: date.value,
    sumBefore: readSafeSum(row.others, row.others_too_large),
    balance: readSafeSum(row.counted, row.counted_too_large),
  };
}

function countedNow(row: CountedRow): CountedNow[] {
  const accountId = parseAccountId(row.account_id);
  const id = parseEntryId(row.id);
  const date = parseCivilDate(row.occurred_on);
  if (!accountId.ok || !id.ok || !date.ok) return [];
  const remembered = rememberedDay(row);
  return [
    {
      accountId: accountId.value,
      id: id.value,
      date: date.value,
      sumBefore: readSafeSum(row.before, row.before_too_large),
      balanceOnDate: readSafeSum(row.balance, row.balance_too_large),
      ...(remembered === undefined ? {} : { remembered }),
    },
  ];
}

/**
 * For every open Account that has a count dated `today` or earlier: its latest one (by date, then
 * `created_at`, then id), the sum of Posted Entries before that day and the balance at its end.
 * One statement, so the figures belong to one moment; in Account order. An Account with a row that
 * cannot be read is left out. With `accountId`, only that Account. When a count of `remembered` is
 * dated another day now, one wider statement reads that day's figures with all the others.
 */
export async function listCountedNow(
  client: ReadClient,
  today: CivilDate,
  accountId?: AccountId,
  remembered?: CountedWatches,
): Promise<CountedNow[]> {
  const read = async (moved?: CountedWatches) => {
    const { sql, params } = countedNowSql(today, accountId, moved);
    return (await client.query<CountedRow>(sql, params)).flatMap(countedNow);
  };
  const now = await read();
  const moved = now.some((count) => {
    const watch = remembered?.get(count.accountId);
    return watch?.id === count.id && watch.date !== count.date;
  });
  return moved ? read(remembered) : now;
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
  const { accountId, was, next, counted, balanceOnDate } = question;
  // A moved count was asked with the figures of its remembered day too.
  const moved = was.date === next.date ? undefined : new Map([[accountId, was]]);
  const now = countedNowSql(today, accountId, moved);
  return {
    sql: `EXISTS (SELECT 1 FROM (${now.sql})
      WHERE id = ? AND occurred_on = ? AND "before" = ? AND balance = ?
        ${moved === undefined ? '' : 'AND others = ? AND counted = ?'})`,
    params: [
      ...now.params,
      next.id,
      next.date,
      next.sumBefore,
      balanceOnDate,
      ...(moved === undefined ? [] : [was.sumBefore, counted]),
    ],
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
