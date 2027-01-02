import type { AccountId, BackupEnvelope, BackupTableName } from '@/domain';

import type { SqlValue, Statement } from '../client/db-client';
import {
  deleteDevicePreferenceStatement,
  setDevicePreferenceStatement,
} from '../repositories/device-preferences-repository';
import { placeholders } from '../repositories/sql-fragment';
import { HOME_BOOK_SQL } from '../schema/home-book';
import { clearTableStatement } from './clear-device';
import { SYNCED_TABLE_COLUMNS } from './export-snapshot';

/** The list as given; the compiler refuses one without every synced table. */
function everyTable<const T extends readonly BackupTableName[]>(
  tables: T &
    ([Exclude<BackupTableName, T[number]>] extends [never]
      ? unknown
      : { missing: Exclude<BackupTableName, T[number]> }),
): readonly BackupTableName[] {
  return tables;
}

export const DELETE_ORDER = everyTable([
  'tax_filings',
  'saved_reports',
  'budget_category_limits',
  'budgets',
  'entry_attachments',
  'entries',
  'tax_rates',
  'goals',
  'loans',
  'saved_titles',
  'recently_deleted',
  'delete_markers',
  'categories',
  'accounts',
  'books',
  'synced_settings',
  'custom_currencies',
]);

export const INSERT_ORDER = everyTable([
  'books',
  'accounts',
  'synced_settings',
  'custom_currencies',
  'categories',
  'saved_titles',
  'budgets',
  'goals',
  'loans',
  'budget_category_limits',
  'tax_rates',
  'saved_reports',
  'tax_filings',
  'entries',
  'entry_attachments',
  'recently_deleted',
  'delete_markers',
]);

/** One whole row of a synced table, column by column. */
export function insertRowStatement(
  table: BackupTableName,
  row: object,
  verb: 'INSERT' | 'INSERT OR REPLACE' = 'INSERT',
): Statement {
  const cols = SYNCED_TABLE_COLUMNS[table];
  const record = row as unknown as Record<string, SqlValue>;
  return {
    sql: `${verb} INTO ${table} (${cols.join(', ')}) VALUES (${placeholders(cols.length)})`,
    params: cols.map((col) => record[col] ?? null),
  };
}

export function buildRestoreStatements(
  envelope: Pick<BackupEnvelope, 'data'>,
  currentPrimaryId: AccountId | null,
  nextPrimaryId: AccountId | null,
): Statement[] {
  const statements: Statement[] = [];

  for (const table of DELETE_ORDER) {
    statements.push(clearTableStatement(table));
  }

  for (const table of INSERT_ORDER) {
    for (const row of envelope.data[table]) statements.push(insertRowStatement(table, row));
  }

  // After the file's rows, so that a Home of the file wins: a file without one still gets it.
  statements.push({ sql: HOME_BOOK_SQL });

  // The watch on counted balances is about the rows that were here: it goes with them (#702).
  statements.push(deleteDevicePreferenceStatement('countedBalances'));

  if (nextPrimaryId !== currentPrimaryId) {
    statements.push(
      nextPrimaryId === null
        ? deleteDevicePreferenceStatement('primaryAccountId')
        : setDevicePreferenceStatement('primaryAccountId', nextPrimaryId),
    );
  }

  return statements;
}
