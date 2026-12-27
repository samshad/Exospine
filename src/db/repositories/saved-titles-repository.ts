import {
  deleteMarker,
  MATCH_MODES,
  oneOf,
  parseCategoryId,
  parseSavedTitleId,
  type SavedTitle,
  type SavedTitleId,
  utcMillis,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { guardedMarkerStatement } from './marker-statements';
import { SET_STAMP } from './sql-fragment';
import { SAVED_TITLE_COLUMNS } from './table-columns';

/** A rule whose pattern matches the bound pattern, case and outer spaces ignored (`nameKey`). */
export const SAME_PATTERN = 'lower(trim(pattern)) = lower(trim(?))';

interface SavedTitleRow extends Record<string, string | number | null> {
  id: string;
  pattern: string;
  match_mode: string;
  category_id: string;
  subcategory_id: string | null;
  sort_order: number;
  created_at: number;
}

/** The only place that knows the saved_titles column names; null if the row is unreadable. */
function rowToSavedTitle(row: SavedTitleRow): SavedTitle | null {
  const id = parseSavedTitleId(row.id);
  const matchMode = oneOf(MATCH_MODES, row.match_mode);
  const category = parseCategoryId(row.category_id);
  if (!id.ok || matchMode === null || !category.ok) return null;
  const sub = row.subcategory_id === null ? null : parseCategoryId(row.subcategory_id);
  return {
    id: id.value,
    pattern: row.pattern,
    matchMode,
    categoryId: category.value,
    subcategoryId: sub?.ok ? sub.value : null,
    sortOrder: row.sort_order,
    createdAt: utcMillis(row.created_at),
  };
}

export async function listSavedTitles(client: ReadClient): Promise<SavedTitle[]> {
  const rows = await client.query<SavedTitleRow>(
    `SELECT id, pattern, match_mode, category_id, subcategory_id, sort_order, created_at
      FROM saved_titles ORDER BY sort_order, created_at, id`,
  );
  return rows.flatMap((row) => rowToSavedTitle(row) ?? []);
}

/**
 * Adds the rule at the end of the list. The domain check is the real duplicate
 * check; the guard here only stops two tabs racing to the same pattern.
 */
export function createSavedTitleStatement(title: SavedTitle, now: UtcMillis): Statement {
  return {
    sql: `INSERT INTO saved_titles (${SAVED_TITLE_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ?, ?, (SELECT COALESCE(MAX(sort_order), -1) + 1 FROM saved_titles), ?, ?
      WHERE NOT EXISTS (SELECT 1 FROM saved_titles WHERE ${SAME_PATTERN})`,
    params: [
      title.id,
      title.pattern,
      title.matchMode,
      title.categoryId,
      title.subcategoryId,
      title.createdAt,
      now,
      title.pattern,
    ],
  };
}

export function updateSavedTitleStatement(title: SavedTitle, now: UtcMillis): Statement {
  return {
    sql: `UPDATE saved_titles
      SET pattern = ?, match_mode = ?, category_id = ?, subcategory_id = ?,
        ${SET_STAMP}
      WHERE id = ?
        AND NOT EXISTS (
          SELECT 1 FROM saved_titles
          WHERE ${SAME_PATTERN} AND id <> ?)`,
    params: [
      title.pattern,
      title.matchMode,
      title.categoryId,
      title.subcategoryId,
      now,
      title.id,
      title.pattern,
      title.id,
    ],
  };
}

/**
 * Removes the rule with a `saved_titles` Delete Marker stamped `max(now, updated_at + 1)`, in one
 * batch. No Recently Deleted copy and no Undo (spec #82 story 12).
 */
export function deleteSavedTitleStatements(id: SavedTitleId, now: UtcMillis): Statement[] {
  return [
    guardedMarkerStatement(
      deleteMarker('saved-title', { table: 'saved_titles', id, updatedAt: now }, now),
      now,
      'FROM saved_titles WHERE id = ?',
      [id],
    ),
    deleteSavedTitleRowStatement(id),
  ];
}

/** Removes one rule row. The caller adds the marker (and, for a Category delete, the bin item). */
export function deleteSavedTitleRowStatement(id: SavedTitleId): Statement {
  return { sql: 'DELETE FROM saved_titles WHERE id = ?', params: [id] };
}
