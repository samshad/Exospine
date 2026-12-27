import type { Entry, Loan } from '@/domain';

import type { SqlValue } from '../client/db-client';
import {
  type RefusedCode,
  type RefusedItem,
  RefusedWriteError,
} from '../client/refused-write-error';

type Row = Record<string, SqlValue>;
type Run = (sql: string, params: readonly SqlValue[]) => Row[];

/** How many rows a Transfer group has now. */
const sizeOf = (group: string) =>
  `(SELECT COUNT(*) FROM main.entries WHERE transfer_group = ${group})`;

/** 1 when the group is right: one row out, one in, same amount and currency, two Accounts (NULL is none). */
const isRight = (group: string) => `(SELECT COUNT(*) = 2
    AND TOTAL(direction = 'outflow') = 1 AND TOTAL(direction = 'inflow') = 1
    AND MIN(amount) = MAX(amount) AND MIN(currency) = MAX(currency)
    AND COUNT(DISTINCT account_id) = 2
  FROM main.entries WHERE transfer_group = ${group})`;

/**
 * 1 when the group has two halves that both wait. A settled pair is not guarded: the Undo of the
 * payment of one waiting half puts a paid and waiting pair back from two paid halves. Nor is a half
 * of another kind, or with an id the app cannot read (`hasIdShape`): the app pays the other one
 * alone, and Auto-pay is one write for all that is due. `isRight` covers the other columns.
 */
const bothWait = (group: string) => `(SELECT COUNT(*) = 2
    AND MIN(status) = 'scheduled' AND MAX(status) = 'scheduled'
    AND MIN(kind) = 'transfer' AND MAX(kind) = 'transfer'
    AND TOTAL(id GLOB '*[^A-Za-z0-9_-]*' OR LENGTH(id) > 64) = 0
  FROM main.entries WHERE transfer_group = ${group})`;

// `WHERE NOT EXISTS`, never `INSERT OR IGNORE`: inside a trigger the conflict rule of the outer
// statement wins, so an outer `INSERT OR REPLACE` would overwrite how things stood before.
const noteGroup = (group: string) => `INSERT INTO check_groups (id, size, was_right, both_wait)
  SELECT ${group}, ${sizeOf(group)}, ${isRight(group)}, ${bothWait(group)}
  WHERE ${group} IS NOT NULL AND NOT EXISTS (SELECT 1 FROM check_groups WHERE id = ${group});`;

const notNoted = (table: string) =>
  `NOT EXISTS (SELECT 1 FROM check_rows WHERE tab = '${table}' AND id = NEW.id)`;

/** An insert may meet a row with its id (`OR REPLACE`, `OR IGNORE`, an upsert): note where that one was. */
const noteInserted = (table: string) => `INSERT INTO check_rows (tab, id, existed, account_id)
  SELECT '${table}', NEW.id, EXISTS (SELECT 1 FROM main.${table} WHERE id = NEW.id),
    (SELECT account_id FROM main.${table} WHERE id = NEW.id)
  WHERE ${notNoted(table)};`;

const noteMoved = (table: string) => `INSERT INTO check_rows (tab, id, existed, account_id)
  SELECT '${table}', NEW.id, 1, OLD.account_id
  WHERE OLD.account_id IS NOT NEW.account_id AND ${notNoted(table)};`;

/** A change of any other column (a title, a date) asks nothing. */
const ASKS = ['account_id', 'amount', 'currency', 'direction', 'status', 'transfer_group']
  .map((column) => `OLD.${column} IS NOT NEW.${column}`)
  .join(' OR ');

const TABLES = `
  CREATE TEMP TABLE check_groups
    (id TEXT PRIMARY KEY, size INTEGER, was_right INTEGER, both_wait INTEGER) WITHOUT ROWID;
  CREATE TEMP TABLE check_rows
    (tab TEXT, id TEXT, existed INTEGER, account_id TEXT, PRIMARY KEY (tab, id)) WITHOUT ROWID;
  CREATE TEMP TABLE check_gone (id TEXT PRIMARY KEY) WITHOUT ROWID;`;

/** All `BEFORE`, so that a note tells how things stood before the first touch. */
const TRIGGERS = {
  entries: `
    CREATE TEMP TRIGGER check_entry_insert BEFORE INSERT ON main.entries BEGIN
      ${noteGroup('NEW.transfer_group')}
      ${noteGroup('(SELECT transfer_group FROM main.entries WHERE id = NEW.id)')}
      ${noteInserted('entries')} END;
    CREATE TEMP TRIGGER check_entry_update BEFORE UPDATE ON main.entries WHEN ${ASKS} BEGIN
      ${noteGroup('OLD.transfer_group')} ${noteGroup('NEW.transfer_group')}
      ${noteMoved('entries')} END;
    CREATE TEMP TRIGGER check_entry_delete BEFORE DELETE ON main.entries BEGIN
      ${noteGroup('OLD.transfer_group')} END;`,
  loans: `
    CREATE TEMP TRIGGER check_loan_insert BEFORE INSERT ON main.loans BEGIN
      ${noteInserted('loans')} END;
    CREATE TEMP TRIGGER check_loan_update BEFORE UPDATE ON main.loans
      WHEN OLD.account_id IS NOT NEW.account_id BEGIN ${noteMoved('loans')} END;`,
  accounts: `
    CREATE TEMP TRIGGER check_account_delete BEFORE DELETE ON main.accounts BEGIN
      INSERT INTO check_gone (id)
      SELECT OLD.id WHERE NOT EXISTS (SELECT 1 FROM check_gone WHERE id = OLD.id); END;`,
};

const DROP = `
  DROP TRIGGER IF EXISTS temp.check_entry_insert;
  DROP TRIGGER IF EXISTS temp.check_entry_update;
  DROP TRIGGER IF EXISTS temp.check_entry_delete;
  DROP TRIGGER IF EXISTS temp.check_loan_insert;
  DROP TRIGGER IF EXISTS temp.check_loan_update;
  DROP TRIGGER IF EXISTS temp.check_account_delete;
  DROP TABLE temp.check_groups;
  DROP TABLE temp.check_rows;
  DROP TABLE temp.check_gone;`;

/** Absent and deleted. One that is only absent may still arrive: Sync brings rows in any order. */
const IS_GONE = `NOT EXISTS (SELECT 1 FROM main.accounts a WHERE a.id = t.account_id)
  AND EXISTS (SELECT 1 FROM main.delete_markers m
    WHERE m.table_name = 'accounts' AND m.row_id = t.account_id)`;

/** `CROSS JOIN` keeps the order: from the few touched rows to the big table, never the other way. */
const onGoneAccount = (table: string, columns: string) => `SELECT ${columns}
    FROM check_rows r CROSS JOIN main.${table} t ON t.id = r.id
    WHERE r.tab = '${table}' AND (r.existed = 0 OR t.account_id IS NOT r.account_id) AND ${IS_GONE}
  UNION ALL SELECT ${columns}
    FROM check_gone g CROSS JOIN main.${table} t ON t.account_id = g.id WHERE ${IS_GONE}
  LIMIT 1`;

const ENTRY_COLUMNS =
  't.id, t.transfer_group, t.title, t.amount, t.currency, t.occurred_on, t.category_id';
const LOAN_COLUMNS = 't.id, NULL AS transfer_group, t.name';

/** The noted Entries outside a Transfer, the Transfers and the Loans, without the row that is named. */
const othersOf = (hasEntries: boolean) => `SELECT
    ${
      hasEntries
        ? `(SELECT COUNT(*) FROM check_rows r CROSS JOIN main.entries t ON t.id = r.id
            WHERE r.tab = 'entries' AND t.transfer_group IS NULL AND NOT (?1 = 'entry' AND r.id = ?2))`
        : '0'
    }
    + (SELECT COUNT(*) FROM check_groups WHERE id IS NOT ?3)
    + (SELECT COUNT(*) FROM check_rows WHERE tab = 'loans' AND NOT (?1 = 'loan' AND id = ?2)) AS n`;

/** A right group must stay right or go whole; a group that grows to two or more must be right, so one half may come alone. Two waiting halves never end with two Statuses. */
const BROKEN = `SELECT ${ENTRY_COLUMNS} FROM check_groups g
  CROSS JOIN main.entries t ON t.transfer_group = g.id
  WHERE ((g.was_right OR ${sizeOf('g.id')} > MAX(g.size, 1)) AND NOT ${isRight('g.id')})
    OR (g.was_right AND g.both_wait AND (SELECT COUNT(*) = 2 AND MIN(status) <> MAX(status)
      FROM main.entries WHERE transfer_group = g.id))
  ORDER BY g.id, t.direction DESC, t.id LIMIT 1`;

const entryItem = (row: Row): RefusedItem => ({
  type: 'entry',
  title: row.title as Entry['title'],
  amount: row.amount as Entry['amount'],
  currency: row.currency as Entry['currency'],
  occurredOn: row.occurred_on as Entry['occurredOn'],
  categoryId: row.category_id as Entry['categoryId'],
  transferGroup: row.transfer_group as Entry['transferGroup'],
});

const loanItem = (row: Row): RefusedItem => ({ type: 'loan', name: row.name as Loan['name'] });

function existingTables(run: Run): Set<SqlValue | undefined> {
  const rows = run(
    `SELECT name FROM main.sqlite_master WHERE type = 'table'
      AND name IN ('accounts', 'delete_markers', 'entries', 'loans')`,
    [],
  );
  return new Set(rows.map((row) => row.name));
}

/**
 * Runs `work`, inside an open transaction, then looks only at the rows it touched. Throws
 * `RefusedWriteError` when an Entry or a Loan was put on a deleted Account, or a Transfer was
 * broken; the caller rolls back. The notes are TEMP: never in the file, and gone before the commit.
 */
export function withLedgerCheck(run: Run, work: () => void): void {
  const before = existingTables(run);
  const watched = (['entries', 'loans', 'accounts'] as const).filter((table) => before.has(table));
  if (watched.length === 0) {
    work();
    return;
  }
  run(TABLES + watched.map((table) => TRIGGERS[table]).join(''), []);
  work();

  // Asked again, because `work` may itself drop or rename a table.
  const after = existingTables(run);
  const refuseIfAny = (code: RefusedCode, sql: string, itemOf: (row: Row) => RefusedItem) => {
    const [row] = run(sql, []);
    if (!row) return;
    const item = itemOf(row);
    const [others] = run(othersOf(after.has('entries')), [
      item.type,
      row.id ?? null,
      row.transfer_group ?? null,
    ]);
    throw new RefusedWriteError({ code, item, others: Number(others?.n ?? 0) });
  };
  if (after.has('accounts') && after.has('delete_markers')) {
    if (after.has('entries'))
      refuseIfAny('account-gone', onGoneAccount('entries', ENTRY_COLUMNS), entryItem);
    if (after.has('loans'))
      refuseIfAny('account-gone', onGoneAccount('loans', LOAN_COLUMNS), loanItem);
  }
  if (after.has('entries')) refuseIfAny('transfer-broken', BROKEN, entryItem);
  run(DROP, []);
}
