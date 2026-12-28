import {
  bySortOrder,
  CATEGORY_KINDS,
  type Category,
  type CategoryArchivePlan,
  type CategoryId,
  type CategoryKind,
  type KindSwitchEntry,
  oneOf,
  parseCategoryId,
  STARTER_CATEGORIES,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { ENTRY_SELECT } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { placeholders, SET_STAMP, type SqlFragment } from './sql-fragment';
import { CATEGORY_COLUMNS } from './table-columns';

interface CategoryRow extends Record<string, string | number | null> {
  id: string;
  name: string;
  kind: string;
  parent_id: string | null;
  colour: number | null;
  icon: string | null;
  emoji: string | null;
  sort_order: number;
  is_archived: number;
}

/** The only place that knows the categories column names; null if the row is unreadable. */
function rowToCategory(row: CategoryRow): Category | null {
  const id = parseCategoryId(row.id);
  const kind = oneOf(CATEGORY_KINDS, row.kind);
  if (!id.ok || kind === null) return null;
  const parent = row.parent_id === null ? null : parseCategoryId(row.parent_id);
  return {
    id: id.value,
    name: row.name,
    kind,
    parentId: parent?.ok ? parent.value : null,
    colour: row.colour,
    icon: row.icon,
    emoji: row.emoji,
    sortOrder: row.sort_order,
    isArchived: row.is_archived === 1,
  };
}

export async function listCategories(client: ReadClient): Promise<Category[]> {
  const rows = await client.query<CategoryRow>(
    `SELECT id, name, kind, parent_id, colour, icon, emoji, sort_order, is_archived
      FROM categories`,
  );
  return rows.flatMap((row) => rowToCategory(row) ?? []).sort(bySortOrder);
}

/** One insert per Starter Category (ADR 0010); a second run changes nothing. */
export function starterCategoriesStatements(now: UtcMillis): Statement[] {
  return STARTER_CATEGORIES.map((starter) => ({
    sql: `INSERT OR IGNORE INTO categories
        (id, name, kind, sort_order, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?)`,
    params: [starter.id, starter.name, starter.kind, starter.sortOrder, now, now],
  }));
}

/** The next sort order at the end of the group a Category lives in (`excludeId` stays out of it). */
export function endOfGroup(
  parentId: CategoryId | null,
  kind: CategoryKind,
  excludeId: CategoryId | null,
): { sql: string; params: string[] } {
  const skip = excludeId === null ? '' : ' AND id <> ?';
  const extra = excludeId === null ? [] : [excludeId];
  return parentId === null
    ? {
        sql: `(SELECT COALESCE(MAX(sort_order), -1) + 1 FROM categories
          WHERE parent_id IS NULL AND kind = ?${skip})`,
        params: [kind, ...extra],
      }
    : {
        sql: `(SELECT COALESCE(MAX(sort_order), -1) + 1 FROM categories
          WHERE parent_id = ?${skip})`,
        params: [parentId, ...extra],
      };
}

/** Inserts the Category at the end of its group: a main by Kind, a Subcategory by parent. */
export function createCategoryStatement(category: Category, now: UtcMillis): Statement {
  const order = endOfGroup(category.parentId, category.kind, null);
  return {
    sql: `INSERT INTO categories (${CATEGORY_COLUMNS.join(', ')})
      VALUES (?, ?, ?, ?, ?, ?, ?, ${order.sql}, 0, ?, ?)`,
    params: [
      category.id,
      category.name,
      category.kind,
      category.parentId,
      category.colour,
      category.icon,
      category.emoji,
      ...order.params,
      now,
      now,
    ],
  };
}

/**
 * The new Category of the form: sent again after its answer was lost, it lands without touching the
 * row that is there. The CSV import keeps the plain insert: there the clash refuses a batch whose
 * answer was lost, whole, also when its Entries were deleted since.
 */
export function createCategoryOnceStatement(category: Category, now: UtcMillis): Statement {
  const create = createCategoryStatement(category, now);
  return { ...create, sql: `${create.sql} ON CONFLICT(id) DO NOTHING` };
}

/** Saves name, icon and colour. A Kind that the person did not change is not written (#738). */
export function restyleCategoryStatement(
  { id, name, icon, colour }: Category,
  now: UtcMillis,
): Statement {
  return {
    sql: `UPDATE categories SET name = ?, icon = ?, colour = ?, ${SET_STAMP} WHERE id = ?`,
    params: [name, icon, colour, now, id],
  };
}

/**
 * The guard of a Kind switch planned from `rows`: the Category still stands where it stood, and no
 * other Subcategory came under it, whose Entries nobody checked against the filed returns.
 */
export const sameTree = ({ id, parentId }: Category, rows: readonly Category[]): SqlFragment => ({
  sql: `EXISTS (SELECT 1 FROM categories WHERE id = ? AND parent_id IS ?)
    AND NOT EXISTS (SELECT 1 FROM categories
      WHERE parent_id = ? AND id NOT IN (SELECT value FROM json_each(?)))`,
  params: [
    id,
    parentId,
    id,
    JSON.stringify(rows.filter((row) => row.parentId === id).map((row) => row.id)),
  ],
});

const ENTRIES_OF = `(SELECT COUNT(*) || ':' || COALESCE(SUM(updated_at), 0) FROM entries
  WHERE category_id = ? OR subcategory_id = ?)`;

/**
 * The guard "the Entries of the Category are the ones that were checked against the filed returns,
 * and its row was not saved since". Read it BEFORE the rows. A write behind it must raise the stamp
 * of that row LAST; sent a second time it then changes nothing.
 */
export async function sameUse(client: ReadClient, id: CategoryId): Promise<SqlFragment> {
  const [found] = await client.query<{ state: string; stamp: number }>(
    `SELECT ${ENTRIES_OF} AS state, updated_at AS stamp FROM categories WHERE id = ?`,
    [id, id, id],
  );
  return {
    sql: `${ENTRIES_OF} = ? AND (SELECT updated_at FROM categories WHERE id = ?) = ?`,
    params: [id, id, found?.state ?? '', id, found?.stamp ?? 0],
  };
}

/**
 * True when a Category merge that was pressed at `since` or later has landed. Its Delete Marker has
 * the time of the press; a merge that was planned again has the time of that plan.
 */
export async function categoryMergedSince(client: ReadClient, since: UtcMillis): Promise<boolean> {
  const found = await client.query(
    `SELECT 1 FROM delete_markers
      WHERE table_name = 'categories' AND id LIKE 'merge:%' AND deleted_at >= ? LIMIT 1`,
    [since],
  );
  return found.length > 0;
}

/** Saves name, icon, colour and Kind; a main Category carries its Subcategories to its Kind. */
export function updateCategoryStatements(category: Category, now: UtcMillis): Statement[] {
  const row: Statement = {
    sql: `UPDATE categories SET name = ?, icon = ?, colour = ?, kind = ?,
        ${SET_STAMP}
      WHERE id = ?`,
    params: [category.name, category.icon, category.colour, category.kind, now, category.id],
  };
  if (category.parentId !== null) return [row];
  return [
    row,
    {
      sql: `UPDATE categories SET kind = ?, ${SET_STAMP}
        WHERE parent_id = ? AND kind <> ?`,
      params: [category.kind, now, category.id, category.kind],
    },
  ];
}

/**
 * One update per row whose place changed. `groups` is one id list per section; the new
 * sort order is the index inside its own group. A row missing from `current` gets a
 * statement, but the SQL still skips it (and its stamp) when its place is unchanged.
 */
export function reorderCategoriesStatements(
  current: readonly Category[],
  groups: readonly (readonly CategoryId[])[],
  now: UtcMillis,
): Statement[] {
  const before = new Map(current.map((category) => [category.id, category.sortOrder]));
  return groups.flatMap((ids) =>
    ids.flatMap((id, index): Statement[] =>
      before.get(id) === index
        ? []
        : [
            {
              sql: `UPDATE categories SET sort_order = ?, ${SET_STAMP}
                WHERE id = ? AND sort_order <> ?`,
              params: [index, now, id, index],
            },
          ],
    ),
  );
}

/** Sets or clears the archive flag on every id at once. */
function archiveFlagStatement(
  ids: readonly CategoryId[],
  archived: boolean,
  now: UtcMillis,
): Statement {
  return {
    sql: `UPDATE categories SET is_archived = ?, ${SET_STAMP}
      WHERE id IN (${placeholders(ids.length)})`,
    params: [archived ? 1 : 0, now, ...ids],
  };
}

/** Archives the Category and the Subcategories the plan names. */
export function archiveCategoryStatements(plan: CategoryArchivePlan, now: UtcMillis): Statement[] {
  return [archiveFlagStatement([plan.categoryId, ...plan.subcategoryIds], true, now)];
}

export function unarchiveCategoriesStatement(
  ids: readonly CategoryId[],
  now: UtcMillis,
): Statement {
  return archiveFlagStatement(ids, false, now);
}

/**
 * The Entries naming a Category, for the Kind switch dialog and its refusal; an unreadable row is
 * skipped.
 */
export async function listCategoryEntryFacts(
  client: ReadClient,
  id: CategoryId,
): Promise<KindSwitchEntry[]> {
  const rows = await client.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries WHERE category_id = ? OR subcategory_id = ?`,
    [id, id],
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
}
