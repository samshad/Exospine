// @vitest-environment node
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { migrate } from '../schema/migrate';
import { MIGRATIONS } from '../schema/migrations';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;

afterEach(async () => {
  await client.close();
});

async function columns(table: string): Promise<string[]> {
  const rows = await client.query<{ name: string }>(
    `SELECT name FROM pragma_table_info('${table}')`,
  );
  return rows.map((row) => row.name);
}

describe('migration 0210-entries-categories', () => {
  it('creates categories and entries with every column, and no rows', async () => {
    client = await createMemoryClient();
    await migrate(client);

    expect(await columns('categories')).toEqual([
      'id',
      'name',
      'kind',
      'parent_id',
      'colour',
      'icon',
      'emoji',
      'sort_order',
      'is_archived',
      'created_at',
      'updated_at',
    ]);
    expect(await columns('entries')).toEqual([
      'id',
      'account_id',
      'category_id',
      'subcategory_id',
      'kind',
      'direction',
      'status',
      'amount',
      'currency',
      'occurred_on',
      'time_of_day',
      'title',
      'note',
      'book_id',
      'tax_rate_id',
      'tax_label',
      'tax_rate',
      'tax_amount',
      'tax_is_manual',
      'equivalent_amount',
      'equivalent_currency',
      'transfer_group',
      'loan_id',
      'goal_id',
      'manual_budget_id',
      'excluded_budget_ids',
      'schedule_kind',
      'due_on',
      'repeat_every',
      'repeat_unit',
      'repeat_end_on',
      'next_occurrence_created',
      'series_id',
      'series_on',
      'series_day',
      'created_at',
      'updated_at',
      'goal_takes_out',
      'loan_interest_amount',
      'tax_filing_id',
    ]);
    const counts = await client.query<{ n: number }>('SELECT COUNT(*) AS n FROM categories');
    expect(counts[0]?.n).toBe(0);
  });

  it('creates the list-order index', async () => {
    client = await createMemoryClient();
    await migrate(client);
    const rows = await client.query<{ name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'index' AND name = 'entries_list_order'",
    );
    expect(rows).toHaveLength(1);
  });
});

describe('migration 0240-entry-indexes', () => {
  it('adds the four Entry indexes to a database at 0230 and changes no columns', async () => {
    client = await createMemoryClient();
    const upTo0230 = MIGRATIONS.filter((m) => m.id <= '0230-saved-titles');
    await migrate(client, upTo0230);
    const columnsBefore = await columns('entries');
    await migrate(
      client,
      MIGRATIONS.filter((m) => m.id <= '0240-entry-indexes'),
    );
    const indexes = await client.query<{ name: string }>(
      `SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'entries' AND name LIKE 'entries_by_%' ORDER BY name`,
    );
    expect(indexes.map((i) => i.name)).toEqual([
      'entries_by_account',
      'entries_by_book',
      'entries_by_category',
      'entries_by_transfer_group',
    ]);
    expect(await columns('entries')).toEqual(columnsBefore);
  });
});
