// @vitest-environment node
import { type CategoryId, utcMillis } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { getAutoAddTitles, setAutoAddTitlesStatement } from '../repositories/settings-repository';
import {
  createSavedTitleStatement,
  deleteSavedTitleStatements,
  listSavedTitles,
  updateSavedTitleStatement,
} from '../repositories/saved-titles-repository';
import { migrate } from '../schema/migrate';
import { savedTitleSeed, testSavedTitle } from '../testing/catalog-fixtures';
import { createMemoryClient } from '../testing/memory-client';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const open = async () => {
  client = await createMemoryClient();
  await migrate(client);
};
const now = (n: number) => utcMillis(n);
const cat = (id: string) => id as CategoryId;

describe('Saved Titles', () => {
  it('creates a rule and lists it back', async () => {
    await open();
    const title = testSavedTitle({ subcategoryId: cat('cat-sub') });
    await client.transaction([createSavedTitleStatement(title, now(5))]);

    expect(await listSavedTitles(client)).toEqual([title]);
    expect(await client.query('SELECT updated_at FROM saved_titles')).toEqual([{ updated_at: 5 }]);
  });

  it('puts a new rule at the end of the list', async () => {
    await open();
    await client.transaction(
      savedTitleSeed([
        testSavedTitle({ id: 'a' as never, pattern: 'A' }),
        testSavedTitle({ id: 'b' as never, pattern: 'B' }),
      ]),
    );

    expect((await listSavedTitles(client)).map((t) => [t.pattern, t.sortOrder])).toEqual([
      ['A', 0],
      ['B', 1],
    ]);
  });

  it('refuses a duplicate pattern, ignoring case and spaces', async () => {
    await open();
    await client.transaction(savedTitleSeed([testSavedTitle()]));
    await client.transaction([
      createSavedTitleStatement(
        testSavedTitle({ id: 'title-2' as never, pattern: '  CORNER store ' }),
        now(2),
      ),
    ]);

    expect(await listSavedTitles(client)).toHaveLength(1);
  });

  it('updates pattern, mode and pair, keeps order and created time, and moves the stamp forward', async () => {
    await open();
    await client.transaction(savedTitleSeed([testSavedTitle()]));
    await client.transaction([
      updateSavedTitleStatement(
        testSavedTitle({ pattern: 'Cafe', matchMode: 'exact', categoryId: cat('cat-dining') }),
        now(9),
      ),
    ]);

    expect(await listSavedTitles(client)).toEqual([
      testSavedTitle({ pattern: 'Cafe', matchMode: 'exact', categoryId: cat('cat-dining') }),
    ]);
    // Seeded at 1000; a device clock behind that still stamps the row newer.
    expect(await client.query('SELECT updated_at FROM saved_titles')).toEqual([
      { updated_at: 1001 },
    ]);
  });

  it("refuses an update onto another rule's pattern but allows its own", async () => {
    await open();
    await client.transaction(
      savedTitleSeed([
        testSavedTitle(),
        testSavedTitle({ id: 'title-2' as never, pattern: 'Cafe' }),
      ]),
    );
    await client.transaction([
      updateSavedTitleStatement(
        testSavedTitle({ id: 'title-2' as never, pattern: 'corner STORE' }),
        now(3),
      ),
      updateSavedTitleStatement(
        testSavedTitle({ pattern: 'CORNER store', matchMode: 'exact' }),
        now(3),
      ),
    ]);

    const rows = await listSavedTitles(client);
    expect(rows.map((t) => [t.pattern, t.matchMode])).toEqual([
      ['CORNER store', 'exact'],
      ['Cafe', 'contains'],
    ]);
  });

  it('lists by sort order, created time, then id', async () => {
    await open();
    const rows = [
      ['c', 1, 10],
      ['b', 0, 20],
      ['a', 0, 20],
      ['d', 0, 5],
    ] as const;
    await client.transaction(
      rows.map(([id, sort, created]) => ({
        sql: `INSERT INTO saved_titles
          (id, pattern, match_mode, category_id, sort_order, created_at, updated_at)
          VALUES (?, ?, 'contains', 'cat-x', ?, ?, 0)`,
        params: [id, id, sort, created],
      })),
    );

    expect((await listSavedTitles(client)).map((t) => t.id)).toEqual(['d', 'a', 'b', 'c']);
  });

  it('skips a row with an unknown mode or a bad id', async () => {
    await open();
    await client.transaction([
      {
        sql: `INSERT INTO saved_titles (id, pattern, match_mode, category_id, created_at, updated_at)
          VALUES ('ok', 'p', 'contains', 'cat-x', 1, 1), ('bad mode', 'q', 'contains', 'cat-x', 1, 1),
            ('m', 'r', 'regex', 'cat-x', 1, 1)`,
        params: [],
      },
    ]);

    expect((await listSavedTitles(client)).map((t) => t.id)).toEqual(['ok']);
  });
});

describe('Automatically Add Titles', () => {
  it('reads as on with no row', async () => {
    await open();
    expect(await getAutoAddTitles(client)).toBe(true);
  });

  it('writes off and on, in synced_settings only', async () => {
    await open();
    await client.transaction([setAutoAddTitlesStatement(false, now(1))]);
    expect(await getAutoAddTitles(client)).toBe(false);
    await client.transaction([setAutoAddTitlesStatement(true, now(2))]);
    expect(await getAutoAddTitles(client)).toBe(true);

    expect(await client.query('SELECT key, value, updated_at FROM synced_settings')).toEqual([
      { key: 'autoAddTitles', value: 'true', updated_at: 2 },
    ]);
    await client.transaction([setAutoAddTitlesStatement(false, now(1))]);
    expect(await client.query('SELECT updated_at FROM synced_settings')).toEqual([
      { updated_at: 3 },
    ]);
    expect(await client.query('SELECT COUNT(*) AS n FROM device_preferences')).toEqual([{ n: 0 }]);
  });

  it('reads anything but false as on', async () => {
    await open();
    await client.transaction([
      {
        sql: "INSERT INTO synced_settings (key, value, updated_at) VALUES ('autoAddTitles', 'maybe', 1)",
        params: [],
      },
    ]);
    expect(await getAutoAddTitles(client)).toBe(true);
  });
});

describe('Saved Title delete', () => {
  it('removes the rule and writes a saved_titles marker stamped after the row updated_at, with no bin copy', async () => {
    await open();
    await client.transaction(savedTitleSeed([testSavedTitle({ id: 'a' as never, pattern: 'A' })]));
    await client.transaction([
      updateSavedTitleStatement(testSavedTitle({ id: 'a' as never, pattern: 'B' }), now(500)),
    ]);
    await client.transaction(deleteSavedTitleStatements('a' as never, now(100)));

    expect(await listSavedTitles(client)).toEqual([]);
    expect(await client.query('SELECT table_name, row_id, deleted_at FROM delete_markers')).toEqual(
      [{ table_name: 'saved_titles', row_id: 'a', deleted_at: 1002 }],
    );
    expect(await client.query('SELECT COUNT(*) AS n FROM recently_deleted')).toEqual([{ n: 0 }]);
  });

  it('names the marker like every delete marker: <prefix>:<table>:<row>', async () => {
    await open();
    await client.transaction(savedTitleSeed([testSavedTitle({ id: 'a' as never, pattern: 'A' })]));
    await client.transaction(deleteSavedTitleStatements('a' as never, now(100)));
    expect(await client.query('SELECT id FROM delete_markers')).toEqual([
      { id: 'saved-title:saved_titles:a' },
    ]);
  });

  it('keeps an older build marker (saved_titles:<id>) and adds its own for a re-delete, one per retry', async () => {
    await open();
    // An older build named the marker `saved_titles:<id>`; the row later came back (a Backup restore).
    await client.transaction([
      {
        sql: `INSERT INTO delete_markers (id, table_name, row_id, deleted_at, created_at, updated_at)
          VALUES ('saved_titles:a', 'saved_titles', 'a', 50, 50, 50)`,
        params: [],
      },
    ]);
    await client.transaction(savedTitleSeed([testSavedTitle({ id: 'a' as never, pattern: 'A' })]));
    await client.transaction(deleteSavedTitleStatements('a' as never, now(100)));
    // A retried write runs the same statements again: no primary key clash, no second marker.
    await client.transaction(deleteSavedTitleStatements('a' as never, now(100)));

    expect(await listSavedTitles(client)).toEqual([]);
    // Markers are read by table and row (the `delete_markers_by_row` index), never by id.
    expect(
      await client.query(
        `SELECT id, deleted_at FROM delete_markers
          WHERE table_name = 'saved_titles' AND row_id = 'a' ORDER BY deleted_at`,
      ),
    ).toEqual([
      { id: 'saved_titles:a', deleted_at: 50 },
      { id: 'saved-title:saved_titles:a', deleted_at: 1001 },
    ]);
  });

  it('writes nothing for a rule that is already gone', async () => {
    await open();
    await client.transaction(deleteSavedTitleStatements('nope' as never, now(100)));
    expect(await client.query('SELECT COUNT(*) AS n FROM delete_markers')).toEqual([{ n: 0 }]);
  });
});
