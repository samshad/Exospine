import {
  type Entry,
  type EntryId,
  type ResolutionPlan,
  type SavedTitle,
  settleNext,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { insertEntryWhenStatement } from './entries-repository';
import { gated } from './guarded-delete-statements';
import { entryLanded, notDeleted, notDeletedSince } from './loan-guards';
import { createSavedTitleStatement } from './saved-titles-repository';
import { readNextStates } from './schedule-queries';
import type { SqlFragment } from './sql-fragment';

/**
 * A new Entry that the Save Tracker may send again when the first answer got lost: the second time
 * it adds nothing, and it never brings back one that was deleted since.
 */
export const insertEntryOnceStatement = (entry: Entry): Statement =>
  insertEntryWhenStatement(entry, notDeleted(entry));

/**
 * A Saved Title that an Entry's save teaches: sent again it adds nothing, also when the rule was
 * changed or deleted since. Not for the Saved Titles screen: it saves a corrected rule under the
 * same id, which would then be dropped without a word.
 */
export const learnSavedTitleOnceStatement = (title: SavedTitle, now: UtcMillis): Statement =>
  gated(createSavedTitleStatement(title, now), {
    sql: `NOT EXISTS (SELECT 1 FROM saved_titles WHERE id = ?) AND NOT EXISTS (
      SELECT 1 FROM delete_markers WHERE table_name = 'saved_titles' AND row_id = ?)`,
    params: [title.id, title.id],
  });

/**
 * A next occurrence of a save. Its id is worked out, so it may have been used before: only a Delete
 * Marker at or after its stamp holds it back.
 */
export const insertNextOnceStatement = (next: Entry): Statement =>
  insertEntryWhenStatement(next, notDeletedSince(next));

/**
 * This very save wrote the next occurrence `next`: the row is there with its `created_at`, or has a
 * Delete Marker that holds the insert back. A row or marker of its worked-out id from before the
 * save does not count. A save gives a next row one time for `createdAt` and `updatedAt`.
 */
export function nextLanded(next: Entry): SqlFragment {
  const kept = notDeletedSince(next);
  return {
    sql: `EXISTS (SELECT 1 FROM entries WHERE id = ? AND created_at = ?) OR NOT (${kept.sql})`,
    params: [next.id, next.createdAt, ...kept.params],
  };
}

const unless = (statement: Statement, { sql, params }: SqlFragment): Statement =>
  gated(statement, { sql: `NOT (${sql})`, params });

/**
 * `statement` (it ends in a WHERE clause) run only until the next occurrence `next` of the same save
 * was written, so that the save sent again overwrites nothing changed since. Put it before the insert
 * of that row. A save without a next row (`undefined`) has nothing to tell by, and runs as it is.
 */
export const untilLanded = (statement: Statement, next: Entry | undefined): Statement =>
  next === undefined ? statement : unless(statement, nextLanded(next));

/** The same, told by a new Entry of the save: its id is random, so any trace of it counts. */
export const untilNewLanded = (statement: Statement, id: EntryId): Statement =>
  unless(statement, entryLanded(id));

/**
 * Fits the rows of one save and their next occurrences to what is stored under the next ids, as a
 * press does (`settleNext`): all statements of the save are made from the result. A save without a
 * next row reads nothing.
 */
export async function settleSave(
  client: ReadClient,
  rows: readonly Entry[],
  next: readonly Entry[],
): Promise<Pick<ResolutionPlan, 'rows' | 'next'>> {
  if (next.length === 0) return { rows, next };
  const states = await readNextStates(
    client,
    next.map((row) => row.id),
  );
  return settleNext({ before: [], rows, next }, states);
}
