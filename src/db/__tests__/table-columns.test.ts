// @vitest-environment node
import { type BackupTableName, SYNCED_BACKUP_TABLES } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { ENTRY_COLUMNS } from '../repositories/entry-columns';
import { BIN_COLUMNS } from '../repositories/recently-deleted-row';
import {
  ACCOUNT_COLUMNS,
  ATTACHMENT_COLUMNS,
  BOOK_COLUMNS,
  BUDGET_COLUMNS,
  BUDGET_LIMIT_COLUMNS,
  CATEGORY_COLUMNS,
  CUSTOM_CURRENCY_COLUMNS,
  GOAL_COLUMNS,
  LOAN_COLUMNS,
  MARKER_COLUMNS,
  SAVED_REPORT_COLUMNS,
  SAVED_TITLE_COLUMNS,
  SETTING_COLUMNS,
  TAX_FILING_COLUMNS,
  TAX_RATE_COLUMNS,
} from '../repositories/table-columns';
import { migrate } from '../schema/migrate';
import { SYNCED_TABLE_COLUMNS } from '../snapshot/export-snapshot';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

/** The list the full-row writes use, per table: a new synced table without one fails typecheck. */
const WRITE_COLUMNS: Readonly<Record<BackupTableName, readonly string[]>> = {
  books: BOOK_COLUMNS,
  accounts: ACCOUNT_COLUMNS,
  synced_settings: SETTING_COLUMNS,
  categories: CATEGORY_COLUMNS,
  entries: ENTRY_COLUMNS,
  saved_titles: SAVED_TITLE_COLUMNS,
  recently_deleted: BIN_COLUMNS,
  delete_markers: MARKER_COLUMNS,
  custom_currencies: CUSTOM_CURRENCY_COLUMNS,
  budgets: BUDGET_COLUMNS,
  budget_category_limits: BUDGET_LIMIT_COLUMNS,
  goals: GOAL_COLUMNS,
  loans: LOAN_COLUMNS,
  tax_rates: TAX_RATE_COLUMNS,
  saved_reports: SAVED_REPORT_COLUMNS,
  tax_filings: TAX_FILING_COLUMNS,
  entry_attachments: ATTACHMENT_COLUMNS,
};

async function storedColumns(table: BackupTableName): Promise<string[]> {
  client = await createMemoryClient();
  await migrate(client);
  const rows = await client.query<{ name: string }>('SELECT name FROM pragma_table_info(?)', [
    table,
  ]);
  return rows.map((row) => row.name);
}

describe('SYNCED_TABLE_COLUMNS', () => {
  it('covers the Budget tables', async () => {
    client = await createMemoryClient();
    expect(Object.keys(SYNCED_TABLE_COLUMNS)).toEqual(
      expect.arrayContaining(['budgets', 'budget_category_limits']),
    );
  });

  it.each(SYNCED_BACKUP_TABLES)('%s lists every stored column, in table order', async (table) => {
    const stored = await storedColumns(table);
    expect(SYNCED_TABLE_COLUMNS[table]).toEqual(stored);
  });
});

describe('the column lists of the full-row writes', () => {
  it.each(SYNCED_BACKUP_TABLES)('%s has every stored column, in table order', async (table) => {
    const stored = await storedColumns(table);
    expect(WRITE_COLUMNS[table]).toEqual(stored);
  });
});
