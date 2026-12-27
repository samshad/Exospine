// @vitest-environment node
import { buildDeleteBundle, type Entry, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient, Statement } from '../client/db-client';
import {
  guardedBundleStatements,
  guardedGroupStatements,
} from '../repositories/guarded-delete-statements';
import { made, openLedger } from './overview-fixture';

let client: DbClient | undefined;
afterEach(async () => {
  await client?.close();
  client = undefined;
});

const NOW = utcMillis(9000);
const ALWAYS = { sql: '1 = 1', params: [] };
const NEVER = { sql: '1 = 0', params: [] };
const ENTRIES = ['a', 'b', 'c'].map((id) => made(id, '2027-01-10'));

const bundleOf = (entries: readonly Entry[]) =>
  buildDeleteBundle(
    entries.map((entry) => ({ type: 'entry', entry, categoryName: null })),
    NOW,
    'group',
  );

const oneLine = ({ sql, params }: Statement) => ({ sql: sql.replace(/\s+/g, ' '), params });

it('writes the statements of one item as before', () => {
  const guard = { sql: 'guard = ?', params: ['g'] };
  const before = [{ sql: 'before', params: [] }];
  const written = guardedBundleStatements(bundleOf(ENTRIES.slice(0, 1)), guard, NOW, before);
  expect(written.map(oneLine)).toMatchInlineSnapshot(`
    [
      {
        "params": [
          "group:entries:a",
          "entries",
          "a",
          9000,
          9000,
          9000,
          "a",
          "g",
        ],
        "sql": "INSERT OR REPLACE INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at) SELECT ?, ?, ?, MAX(?, updated_at + 1), MAX(?, updated_at + 1), MAX(?, updated_at + 1) FROM entries WHERE id = ? AND (guard = ?)",
      },
      {
        "params": [
          "group:a",
          "group",
          "entry",
          "a",
          "{"type":"entry","rows":[{"id":"a","account_id":"default","category_id":"cat-groceries","subcategory_id":null,"kind":"standard","direction":"outflow","status":"posted","amount":1200,"currency":"CAD","occurred_on":"2027-01-10","time_of_day":null,"title":"","note":"","book_id":"home","tax_rate_id":null,"tax_label":null,"tax_rate":null,"tax_amount":null,"tax_is_manual":0,"equivalent_amount":null,"equivalent_currency":null,"transfer_group":null,"loan_id":null,"goal_id":null,"manual_budget_id":null,"excluded_budget_ids":"[]","schedule_kind":null,"due_on":null,"repeat_every":null,"repeat_unit":null,"repeat_end_on":null,"next_occurrence_created":0,"series_id":null,"series_on":null,"series_day":null,"created_at":1000,"updated_at":1000,"goal_takes_out":0,"loan_interest_amount":null,"tax_filing_id":null}]}",
          "No category",
          1200,
          "CAD",
          "2027-01-10",
          "["default"]",
          "["cat-groceries"]",
          "["home"]",
          9000,
          "a",
          9000,
          "a",
          9000,
          "a",
          "g",
        ],
        "sql": "INSERT OR REPLACE INTO recently_deleted (id, group_id, item_type, item_id, rows_json, title, amount_minor, currency, entry_date, account_ids, category_ids, book_ids, deleted_at, created_at, updated_at) SELECT ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, MAX(?, COALESCE((SELECT MAX(updated_at) + 1 FROM entries WHERE id IN (?)), 0)), MAX(?, COALESCE((SELECT MAX(updated_at) + 1 FROM entries WHERE id IN (?)), 0)), MAX(?, COALESCE((SELECT MAX(updated_at) + 1 FROM entries WHERE id IN (?)), 0)) WHERE guard = ?",
      },
      {
        "params": [],
        "sql": "before",
      },
      {
        "params": [
          "a",
          "g",
        ],
        "sql": "DELETE FROM entries WHERE id = ? AND (guard = ?)",
      },
    ]
  `);
});

describe('guardedGroupStatements', () => {
  const group = (guard = ALWAYS) => guardedGroupStatements(bundleOf(ENTRIES), guard, NOW);
  const open = async () => {
    client = await openLedger(ENTRIES);
    return client;
  };
  const count = async (db: DbClient, table: string) =>
    (await db.query<{ n: number }>(`SELECT COUNT(*) AS n FROM ${table}`))[0]?.n;
  const counts = async (db: DbClient) => [
    await count(db, 'entries'),
    await count(db, 'recently_deleted'),
    await count(db, 'delete_markers'),
  ];

  it('moves every row, and nothing more when it is sent again', async () => {
    const db = await open();
    await db.transaction(group());
    expect(await counts(db)).toEqual([0, 3, 3]);
    await db.transaction(group());
    expect(await counts(db)).toEqual([0, 3, 3]);
  });

  it('writes nothing while the first guard does not hold', async () => {
    const db = await open();
    await db.transaction(group(NEVER));
    expect(await counts(db)).toEqual([3, 0, 0]);
  });

  it('leaves rows that have another stamp, also when the first marker stands', async () => {
    const db = await open();
    const [marker] = group();
    if (marker === undefined) throw new Error('no statement');
    await db.transaction([marker]);
    await db.transaction([{ sql: 'UPDATE entries SET updated_at = 9500' }]);
    const markers = await db.query('SELECT * FROM delete_markers');
    await db.transaction(group());
    expect(await counts(db)).toEqual([3, 0, 1]);
    // The first marker is not stamped again either: its row is live.
    expect(await db.query('SELECT * FROM delete_markers')).toEqual(markers);
  });
});
