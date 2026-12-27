import { type Entry, type ItemPayload, type UtcMillis } from '@/domain';

import type { Statement } from '../client/db-client';
import { goalSnapshot } from './goal-row';
import { BIN_EXISTS } from './recently-deleted-row';
import {
  reinsertRowWithEntriesStatements,
  removeRowWithEntriesStatements,
} from './recently-deleted-row-statements';
import { SET_STAMP } from './sql-fragment';

type GoalPayload = Extract<ItemPayload, { type: 'goal' }>;

/** Removes the Goal row, then each Scheduled Entry (`removeEntry` makes the delete). */
export function removeGoalRowsStatements(
  payload: GoalPayload,
  removeEntry: (id: string) => Statement,
): Statement[] {
  return removeRowWithEntriesStatements('goals', payload.goal.id, payload.entries, removeEntry);
}

/**
 * Puts a Goal back: the row, then each Scheduled Entry as stored (`insertEntry` makes the guarded
 * insert, stamped like the restore). Posted and Skipped Entries never left, so they already link to it.
 */
export function reinsertGoalRowsStatements(
  payload: GoalPayload,
  itemId: string,
  updatedAt: UtcMillis,
  insertEntry: (entry: Entry) => Statement,
): Statement[] {
  return reinsertRowWithEntriesStatements(
    'goals',
    goalSnapshot(payload.goal),
    payload.entries,
    itemId,
    updatedAt,
    insertEntry,
  );
}

/**
 * True for an `entries` row whose Goal link no longer fits: the live Goal has another currency, or
 * the Goal is not live and Recently Deleted holds none of that id in the row's currency.
 */
export const GOAL_LINK_UNFIT = `entries.goal_id IS NOT NULL AND (
    EXISTS (SELECT 1 FROM goals
      WHERE goals.id = entries.goal_id AND goals.currency <> entries.currency)
    OR (NOT EXISTS (SELECT 1 FROM goals WHERE goals.id = entries.goal_id)
      AND NOT EXISTS (SELECT 1 FROM recently_deleted AS bin
        WHERE bin.item_type = 'goal' AND bin.item_id = entries.goal_id
          AND bin.currency = entries.currency)))`;

/**
 * A restored Entry drops a Goal link that no longer fits, so a live Entry never names a Goal that is
 * gone for good (story 46) or one in another currency. A binned Goal in the Entry's currency keeps
 * the link: the Goal item brings it back, or Delete forever unlinks it. Runs right after the Entry
 * insert.
 */
export function dropUnfitGoalLinkStatement(entryId: string, itemId: string): Statement {
  return {
    sql: `UPDATE entries SET goal_id = NULL
      WHERE id = ? AND ${BIN_EXISTS} AND ${GOAL_LINK_UNFIT}`,
    params: [entryId, itemId],
  };
}

/**
 * Delete forever of a Goal item: every Entry still linked to a Goal that is not live is unlinked
 * (Posted and Skipped Entries kept the link while it sat in the bin). A restore puts the Goal row
 * back first, so the same drop statements leave the links alone there.
 */
export function unlinkGoneGoalStatements(payload: GoalPayload, stamp: UtcMillis): Statement[] {
  const { id } = payload.goal;
  return [
    {
      sql: `UPDATE entries SET goal_id = NULL, ${SET_STAMP}
        WHERE goal_id = ? AND NOT EXISTS (SELECT 1 FROM goals WHERE id = ?)`,
      params: [stamp, id, id],
    },
  ];
}
