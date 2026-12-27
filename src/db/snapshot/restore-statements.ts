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

const DELETE_ORDER: readonly BackupTableName[] = [
  'tax_filings',
  'saved_reports',
  'budget_category_limits',
  'budgets',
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
];

const INSERT_ORDER: readonly BackupTableName[] = [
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
  'recently_deleted',
  'delete_markers',
];

export function buildRestoreStatements(
  envelope: BackupEnvelope,
  currentPrimaryId: AccountId | null,
  nextPrimaryId: AccountId | null,
): Statement[] {
  const statements: Statement[] = [];

  for (const table of DELETE_ORDER) {
    statements.push(clearTableStatement(table));
  }

  for (const table of INSERT_ORDER) {
    const cols = SYNCED_TABLE_COLUMNS[table];
    const sql = `INSERT INTO ${table} (${cols.join(', ')}) VALUES (${placeholders(cols.length)})`;
    for (const row of envelope.data[table]) {
      const record = row as unknown as Record<string, SqlValue>;
      statements.push({
        sql,
        params: cols.map((col) => record[col] ?? null),
      });
    }
  }

  // After the file's rows, so that a Home of the file wins: a file without one still gets it.
  statements.push({ sql: HOME_BOOK_SQL });

  // Defense-in-depth: fail and roll back atomically if SQLite reports any FK violation.
  statements.push({
    sql: `INSERT INTO synced_settings (key, value, updated_at)
      SELECT 'fk_check', NULL, 0 WHERE EXISTS (SELECT 1 FROM pragma_foreign_key_check)`,
  });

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
