import type { Entry, EntryId, SavedTitle, UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { insertEntryWhenStatement } from './entries-repository';
import { gated } from './guarded-delete-statements';
import { entryLanded, notDeleted } from './loan-guards';
import { createSavedTitleStatement } from './saved-titles-repository';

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
 * `statement` (it ends in a WHERE clause) run only until the new Entry `id` of the same save was
 * written, so that the save sent again overwrites nothing changed since. Put it before the insert
 * of that Entry. A save without a new Entry (`undefined`) has nothing to tell by, and runs as it is.
 */
export function untilLanded(statement: Statement, id: EntryId | undefined): Statement {
  if (id === undefined) return statement;
  const { sql, params } = entryLanded(id);
  return gated(statement, { sql: `NOT (${sql})`, params });
}
