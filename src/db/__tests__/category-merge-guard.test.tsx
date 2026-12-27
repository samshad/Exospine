/** The Category merge batch is all or nothing, also when another write went in between (#738). */
import { type CategoryId, type EntryId, utcMillis } from '@/domain';
import { describe, expect, it } from 'vitest';

import type { ReadClient, SqlValue, Statement } from '../client/db-client';
import { upsertLimit } from '../repositories/budget-limit-writes';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { createEntryStatement } from '../repositories/entries-repository';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { limitOn, open, source, target } from './category-merge-guard-setup';

const NOW = utcMillis(1_000_000);
/** A Subcategory of the target named like the source's one: the merge removes the source's. */
const twin = testCategory({ id: 'm-twin' as CategoryId, name: 'm-sub', parentId: target.id });
const touch = (table: string): Statement => ({
  sql: `UPDATE ${table} SET updated_at = updated_at + 1`,
});

async function planned() {
  const app = await open();
  await app.db.transaction(categorySeed([twin]));
  const built = await mergeCategoryStatements(app.db, source, target, NOW);
  if (!built.ok) throw new Error(built.error);
  return { ...app, statements: built.value };
}

describe('a Category merge planned before another write', () => {
  it('removes the source and the joined Subcategory, with the markers it had before', async () => {
    const app = await planned();
    await app.db.transaction(app.statements);
    expect(await app.ids()).not.toContain(source.id);
    expect(await app.ids()).not.toContain('m-sub');
    expect((await app.mergeMarkers()).map((marker) => marker.id)).toEqual([
      'merge:m-source:categories:m-source',
      'merge:m-source:categories:m-sub',
    ]);
  });

  it.each([
    ['a Category was changed', touch('categories')],
    ['a Budget was changed', touch('budgets')],
    ['a Saved Report was changed', touch('saved_reports')],
    ['the target was deleted', { sql: `DELETE FROM categories WHERE id = 'm-twin'` }],
    ['a limit was added', upsertLimit(limitOn('m-other' as CategoryId, 1), NOW)],
    [
      'something went to the bin',
      {
        sql: `INSERT INTO recently_deleted (id, group_id, item_type, item_id, rows_json, title,
          account_ids, category_ids, book_ids, deleted_at, created_at, updated_at)
          VALUES ('x', 'x', 'budget', 'x', '{}', 'x', '[]', '[]', '[]', 1, 1, 1)`,
      },
    ],
  ])('does nothing at all when %s', async (_name, between) => {
    const app = await planned();
    await app.db.transaction([between]);
    const before = await app.snapshot();
    await app.db.transaction(app.statements);
    expect(await app.snapshot()).toEqual(before);
  });

  it('moves an Entry saved on the source after the plan', async () => {
    const app = await planned();
    await app.db.transaction([
      createEntryStatement(testEntry({ id: 'e-2' as EntryId, categoryId: source.id })),
    ]);
    await app.db.transaction(app.statements);
    expect(
      await app.db.query(`SELECT DISTINCT category_id FROM entries WHERE id IN ('e-1', 'e-2')`),
    ).toEqual([{ category_id: target.id }]);
  });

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
        if (!wrote && sql.includes('FROM categories') && !sql.includes('COUNT(*)')) {
          wrote = true;
          await app.db.transaction([touch('categories')]);
        }
        return rows;
      },
    };
    const built = await mergeCategoryStatements(client, source, target, NOW);
    if (!built.ok) throw new Error(built.error);
    expect(wrote).toBe(true);
    const before = await app.snapshot();
    await app.db.transaction(built.value);
    expect(await app.snapshot()).toEqual(before);
  });

  /** Brings the merged source back, as a Backup would, with the stamp `updatedAt`. */
  const restore = (updatedAt: number) => [
    ...categorySeed([source]),
    { sql: 'UPDATE categories SET updated_at = ? WHERE id = ?', params: [updatedAt, source.id] },
  ];

  it('merges a restored source again, with a newer marker of the same id', async () => {
    const app = await planned();
    await app.db.transaction(app.statements);
    await app.db.transaction(restore(NOW + 5000));
    const again = await mergeCategoryStatements(app.db, source, target, NOW);
    if (!again.ok) throw new Error(again.error);
    await app.db.transaction(again.value);
    expect(await app.ids()).not.toContain(source.id);
    const marker = (await app.mergeMarkers())[0];
    expect(marker?.id).toBe('merge:m-source:categories:m-source');
    expect(marker?.deleted_at).toBe(NOW + 5001);
  });

  it('is not let through by the marker of an earlier merge', async () => {
    const app = await planned();
    await app.db.transaction(app.statements);
    // Older than the marker: a marker that is merely newer than the row would open the merge.
    await app.db.transaction(restore(1));
    const again = await mergeCategoryStatements(app.db, source, target, utcMillis(NOW + 5000));
    if (!again.ok) throw new Error(again.error);
    await app.db.transaction([touch('budgets')]);
    const before = await app.snapshot();
    await app.db.transaction(again.value);
    expect(await app.snapshot()).toEqual(before);
  });
});
