/** A planned Account merge, sent after another write went in between (#738). */
import { type EntryId, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { ReadClient, SqlValue, Statement } from '../client/db-client';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { setDevicePreferenceStatement } from '../repositories/device-preferences-repository';
import { createEntryStatement } from '../repositories/entries-repository';
import { testEntry } from '../testing/entry-fixture';
import { from, into, open, third } from './account-merge-guard-setup';

const NOW = utcMillis(1_000_000);
const intoBin: Statement = {
  sql: `INSERT INTO recently_deleted
    (id, group_id, item_type, item_id, rows_json, title, deleted_at, created_at, updated_at)
    VALUES ('g:x', 'g', 'entry', 'x', '{}', '', 1, 1, 1)`,
};
const touch = (table: string): Statement => ({
  sql: `UPDATE ${table} SET updated_at = updated_at + 1`,
});
const set = (sql: string): Statement => ({ sql, params: [from.id] });

async function planned() {
  const app = await open();
  const statements = await mergeAccountStatements(app.db, from, into, NOW);
  return { ...app, statements };
}

const entry = (id: string, over: Parameters<typeof testEntry>[0]) =>
  createEntryStatement(testEntry({ id: id as EntryId, accountId: from.id, ...over }));

describe('an Account merge planned before another write', () => {
  it.each([
    [
      'the source became the Default Account',
      set('UPDATE accounts SET is_default = 1 WHERE id = ?'),
    ],
    ['the source was edited', set('UPDATE accounts SET updated_at = 5e12 WHERE id = ?')],
    ['a Budget was edited', touch('budgets')],
    ['a Saved Report was edited', touch('saved_reports')],
    ['something went to Recently Deleted', intoBin],
    ['the target was deleted', { sql: 'DELETE FROM accounts WHERE id = ?', params: [into.id] }],
  ])('does nothing at all when %s', async (_name, meanwhile) => {
    const app = await planned();
    await app.db.transaction([setDevicePreferenceStatement('primaryAccountId', from.id)]);
    await app.db.transaction([meanwhile]);
    const before = await app.snapshot();
    await app.db.transaction(app.statements);
    expect(await app.snapshot()).toEqual(before);
  });

  it('plans nothing for a source that is the Default Account by now', async () => {
    const app = await open();
    await app.db.transaction([set('UPDATE accounts SET is_default = 1 WHERE id = ?')]);
    expect(await mergeAccountStatements(app.db, from, into, NOW)).toEqual([]);
  });

  it.each(['posted', 'scheduled', 'skipped'] as const)(
    'moves %s Entries of each kind that were saved after the plan',
    async (status) => {
      const app = await planned();
      const group = 'g-1' as never;
      const toThird = 'g-2' as never;
      await app.db.transaction([
        entry('x-expense', { status }),
        entry('x-income', { status, direction: 'inflow' }),
        entry('x-correction', { status, kind: 'balance-correction', categoryId: null }),
        entry('x-principal', { status, kind: 'loan-principal', categoryId: null }),
        entry('x-payment', { status, kind: 'loan-payment' }),
        entry('x-forgiven', { status, kind: 'loan-forgiveness', categoryId: null }),
        entry('x-half', { status, kind: 'transfer', transferGroup: toThird, categoryId: null }),
        entry('x-other', {
          status,
          kind: 'transfer',
          transferGroup: toThird,
          accountId: third.id,
          direction: 'inflow',
          categoryId: null,
        }),
        entry('x-out', { status, kind: 'transfer', transferGroup: group, categoryId: null }),
        entry('x-in', {
          status,
          kind: 'transfer',
          transferGroup: group,
          accountId: into.id,
          direction: 'inflow',
          categoryId: null,
        }),
      ]);
      await app.db.transaction(app.statements);
      expect(await app.accountIds()).not.toContain(from.id);
      const rows = await app.db.query<{ id: string; account_id: string }>(
        "SELECT id, account_id FROM entries WHERE id LIKE 'x-%' ORDER BY id",
      );
      expect(rows).toEqual([
        { id: 'x-correction', account_id: into.id },
        { id: 'x-expense', account_id: into.id },
        { id: 'x-forgiven', account_id: into.id },
        { id: 'x-half', account_id: into.id },
        { id: 'x-income', account_id: into.id },
        { id: 'x-other', account_id: third.id },
        { id: 'x-payment', account_id: into.id },
        { id: 'x-principal', account_id: into.id },
      ]);
    },
  );

  it('does nothing when it is sent a second time', async () => {
    const app = await planned();
    await app.db.transaction(app.statements);
    const after = await app.snapshot();
    await app.db.transaction(app.statements);
    expect(await app.snapshot()).toEqual(after);
  });

  it('reads the guard before the rows', async () => {
    const app = await open();
    let wrote = false;
    const client: ReadClient = {
      query: async <Row extends Record<string, SqlValue>>(
        sql: string,
        params?: readonly SqlValue[],
      ) => {
        const rows = await app.db.query<Row>(sql, params);
        // Right after the first read of the rows: only an earlier guard can see this write.
        if (!wrote && sql.includes('FROM accounts') && !sql.includes('COUNT(*)')) {
          wrote = true;
          await app.db.transaction([touch('accounts')]);
        }
        return rows;
      },
    };
    const statements = await mergeAccountStatements(client, from, into, NOW);
    expect(wrote).toBe(true);
    const before = await app.snapshot();
    await app.db.transaction(statements);
    expect(await app.snapshot()).toEqual(before);
  });

  it('merges a restored source again, with a newer marker of the same id', async () => {
    const app = await open();
    const source = await app.db.query('SELECT * FROM accounts WHERE id = ?', [from.id]);
    await app.db.transaction(await mergeAccountStatements(app.db, from, into, NOW));
    const [row] = source;
    const columns = Object.keys(row ?? {});
    await app.db.transaction([
      {
        sql: `INSERT INTO accounts (${columns.join(', ')}) VALUES (${columns.map(() => '?').join(', ')})`,
        params: Object.values({ ...row, updated_at: NOW + 5000 }),
      },
    ]);
    await app.db.transaction(await mergeAccountStatements(app.db, from, into, NOW));
    expect(await app.accountIds()).not.toContain(from.id);
    const markers = await app.db.query(
      "SELECT id, deleted_at FROM delete_markers WHERE table_name = 'accounts'",
    );
    expect(markers).toEqual([{ id: 'merge:acc-from:accounts:acc-from', deleted_at: NOW + 5001 }]);
  });
});
