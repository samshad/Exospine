// @vitest-environment node
import { type AccountId, DEFAULT_ACCOUNT_ID } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, SqlValue } from '../client/db-client';
import { ENTRY_COLUMNS } from '../repositories/entry-columns';
import { entryParams } from '../repositories/entry-row';
import { placeholders } from '../repositories/sql-fragment';
import { migrate } from '../schema/migrate';
import { MIGRATIONS } from '../schema/migrations';
import { testTransfer } from '../testing/entry-fixture';
import { createMemoryClient } from '../testing/memory-client';

const NEW = '0332-goal-takes-out';
let client: DbClient;
afterEach(async () => {
  await client.close();
});

const tableInfo = () =>
  client.query<{ name: string; type: string; notnull: number; dflt_value: string | null }>(
    `SELECT name, type, "notnull", dflt_value FROM pragma_table_info('entries') ORDER BY name`,
  );
const stored = () => client.query<Record<string, SqlValue>>('SELECT * FROM entries ORDER BY id');

/** A database as the live app left it: every migration up to 0442, without 0332, and two rows. */
async function liveDatabase(): Promise<void> {
  client = await createMemoryClient();
  await migrate(
    client,
    MIGRATIONS.filter((m) => m.id !== NEW),
  );
  const added: string[] = ['goal_takes_out', 'loan_interest_amount'];
  const columns = ENTRY_COLUMNS.filter((column) => !added.includes(column));
  const rows = testTransfer('g', DEFAULT_ACCOUNT_ID, 'b' as AccountId, { goalId: 'trip' });
  await client.transaction(
    rows.map((entry) => ({
      sql: `INSERT INTO entries (${columns.join(', ')}) VALUES (${placeholders(columns.length)})`,
      params: entryParams(entry).filter((_, at) => !added.includes(ENTRY_COLUMNS[at] ?? '')),
    })),
    { unchecked: true },
  );
}

describe('migration 0332-goal-takes-out', () => {
  it('runs on a database that already has 0441 and 0442, and changes no other value', async () => {
    await liveDatabase();
    const before = await stored();
    expect(before).toHaveLength(2);

    const result = await migrate(client);

    expect(result).toEqual({ ok: true, value: [NEW] });
    expect(await stored()).toEqual(before.map((row) => ({ ...row, goal_takes_out: 0 })));
  });

  it('gives a new database the same columns', async () => {
    await liveDatabase();
    await migrate(client);
    const upgraded = await tableInfo();
    await client.close();

    client = await createMemoryClient();
    await migrate(client);

    expect(await tableInfo()).toEqual(upgraded);
    expect(upgraded).toContainEqual({
      name: 'goal_takes_out',
      type: 'INTEGER',
      notnull: 1,
      dflt_value: '0',
    });
  });

  it('changes nothing when the database is opened twice', async () => {
    await liveDatabase();
    await migrate(client);
    const once = await stored();

    expect(await migrate(client)).toEqual({ ok: true, value: [] });
    expect(await stored()).toEqual(once);
  });
});
