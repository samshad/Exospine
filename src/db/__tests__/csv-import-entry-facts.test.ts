import { describe, expect, it } from 'vitest';

import { listSavedEntryFacts } from '../repositories/csv-import-repository';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { migrate } from '../schema/migrate';

const insert = (id: string, account: string | null, status: string, date = '2026-01-02') => ({
  sql: `INSERT INTO entries (id, account_id, occurred_on, kind, direction, status, amount, currency, title, created_at, updated_at)
        VALUES (?, ?, ?, 'standard', 'outflow', ?, 500, 'CAD', ?, 1, 1)`,
  params: [id, account, date, status, id],
});

describe('the saved facts a CSV import matches rows with (#748)', () => {
  it('reads Posted and Scheduled Entries of an Account, and leaves out what cannot be read', async () => {
    const client = await createMemoryClient();
    await migrate(client);
    await client.transaction([
      accountStatement(testAccount({ id: 'a1' as never })),
      insert('posted', 'a1', 'posted'),
      insert('scheduled', 'a1', 'scheduled'),
      insert('skipped', 'a1', 'skipped'),
      insert('loose', null, 'posted'),
      insert('unreadable', 'a1', 'posted', 'some day'),
    ]);

    expect(await listSavedEntryFacts(client)).toEqual(
      ['posted', 'scheduled'].map((title) => ({
        accountId: 'a1',
        occurredOn: '2026-01-02',
        direction: 'outflow',
        amount: 500,
        title,
        kind: 'standard',
        categoryId: null,
        subcategoryId: null,
      })),
    );
  });

  it('reads the kind and the Category ids, and leaves out only a row of an unreadable kind', async () => {
    const client = await createMemoryClient();
    await migrate(client);
    const set = (id: string, assignments: string) => ({
      sql: `UPDATE entries SET ${assignments} WHERE id = ?`,
      params: [id],
    });
    await client.transaction([
      accountStatement(testAccount({ id: 'a1' as never })),
      insert('a', 'a1', 'posted'),
      insert('b', 'a1', 'posted'),
      insert('c', 'a1', 'posted'),
      set('a', "category_id = 'food', subcategory_id = 'coffee'"),
      set('b', "kind = 'transfer', category_id = ''"),
      set('c', "kind = 'mystery'"),
    ]);

    expect(await listSavedEntryFacts(client)).toMatchObject([
      { title: 'a', kind: 'standard', categoryId: 'food', subcategoryId: 'coffee' },
      { title: 'b', kind: 'transfer', categoryId: null, subcategoryId: null },
    ]);
    expect(await listSavedEntryFacts(client)).toHaveLength(2);
  });
});
