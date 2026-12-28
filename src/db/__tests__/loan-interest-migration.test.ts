/** Saved rows gain empty interest columns, and an old Recently Deleted Entry no interest (#793). */
// @vitest-environment node
import { type MinorUnits, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, SqlValue } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
import { ENTRY_COLUMNS } from '../repositories/entry-columns';
import { entryParams } from '../repositories/entry-row';
import { listAllBinItems } from '../repositories/recently-deleted-repository';
import { planRestoreItem } from '../repositories/recently-deleted-restore';
import { LOAN_EDIT_COLUMNS } from '../repositories/loan-row';
import { placeholders } from '../repositories/sql-fragment';
import { migrate } from '../schema/migrate';
import { MIGRATIONS } from '../schema/migrations';
import type { Database } from '../startup/start-database';
import { binEntry, binned, openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testEntry } from '../testing/entry-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

const NEW = '0333-loan-interest';

describe('migration 0333-loan-interest', () => {
  let client: DbClient;
  afterEach(async () => {
    await client.close();
  });

  const stored = (table: 'entries' | 'loans') =>
    client.query<Record<string, SqlValue>>(`SELECT * FROM ${table} ORDER BY id`);

  /** A database as the live app left it: every migration up to 0442, without 0333, and two rows. */
  async function liveDatabase(): Promise<void> {
    client = await createMemoryClient();
    await migrate(
      client,
      MIGRATIONS.filter((m) => m.id !== NEW),
    );
    const columns = ENTRY_COLUMNS.filter((column) => column !== 'loan_interest_amount');
    const params = entryParams(testEntry({ loanId: 'loan-1' })).filter(
      (_, at) => ENTRY_COLUMNS[at] !== 'loan_interest_amount',
    );
    const loanColumns = [
      'id',
      ...LOAN_EDIT_COLUMNS,
      'is_archived',
      'sort_order',
      'created_at',
      'updated_at',
    ];
    const loanValues = [...(loanStatement(testLoan()).params ?? []), 0, 0];
    const added = ['interest_category_id', 'installment_payment_amount'];
    const oldColumns = loanColumns.filter((column) => !added.includes(column));
    await client.transaction(
      [
        {
          sql: `INSERT INTO entries (${columns.join(', ')}) VALUES (${placeholders(columns.length)})`,
          params,
        },
        {
          sql: `INSERT INTO loans (${oldColumns.join(', ')}) VALUES (${placeholders(oldColumns.length)})`,
          params: loanValues.filter((_, at) => !added.includes(loanColumns[at] ?? '')),
        },
      ],
      { unchecked: true },
    );
  }

  it('runs on a database that already has 0442, and leaves every saved value as it was', async () => {
    await liveDatabase();
    const entries = await stored('entries');
    const loans = await stored('loans');
    expect([entries.length, loans.length]).toEqual([1, 1]);

    const result = await migrate(client);

    expect(result).toEqual({ ok: true, value: [NEW] });
    expect(await stored('entries')).toEqual(
      entries.map((row) => ({ ...row, loan_interest_amount: null })),
    );
    expect(await stored('loans')).toEqual(
      loans.map((row) => ({
        ...row,
        interest_category_id: null,
        installment_payment_amount: null,
      })),
    );
  });
});

describe('the interest of an Entry that comes back', () => {
  let opened: Database[] = [];
  afterEach(() => {
    for (const database of opened) database.tracker.stop();
    opened = [];
  });

  /** A payment with this interest, deleted; `change` rewrites the stored text of the item. */
  async function restored(interest: number | null, change?: [string, string]) {
    const database = await openBinDatabase();
    opened.push(database);
    const row = binEntry('pay', { loanInterestAmount: interest as MinorUnits | null });
    await binned(database, row);
    if (change) {
      await writeBin(database, [
        { sql: 'UPDATE recently_deleted SET rows_json = REPLACE(rows_json, ?, ?)', params: change },
      ]);
    }
    const [item] = await listAllBinItems(database.client);
    const plan = await planRestoreItem(database.client, item?.id ?? '', utcMillis(9000));
    await writeBin(database, plan.statements);
    return getEntry(database.client, row.id);
  }

  it('is empty from an item made before the column', async () => {
    const entry = await restored(null, [',"loan_interest_amount":null', '']);
    expect(entry).toMatchObject({ loanInterestAmount: null });
  });

  it('is the saved amount from an item made with it', async () => {
    expect(await restored(4667)).toMatchObject({ loanInterestAmount: 4667 });
  });

  it('is empty when the stored value is zero', async () => {
    expect(await restored(0)).toMatchObject({ loanInterestAmount: null });
  });
});
