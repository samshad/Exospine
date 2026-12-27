import { buildDeleteBundle, type Entry, type Goal, type GoalId, type UtcMillis } from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { ENTRY_SELECT } from './entry-columns';
import { type EntryRow, rowToEntry } from './entry-row';
import { getGoal } from './goals-repository';
import { guardedBundleStatements, unchangedSinceNow } from './guarded-delete-statements';
import { joinFragments, placeholders, type SqlFragment } from './sql-fragment';

/** The Scheduled Entries linked to the Goal (a Transfer's two halves each count), oldest id first. */
export async function listGoalScheduledEntries(
  client: ReadClient,
  goalId: GoalId,
): Promise<Entry[]> {
  const rows = await client.query<EntryRow>(
    `SELECT ${ENTRY_SELECT} FROM entries WHERE goal_id = ? AND status = 'scheduled' ORDER BY id`,
    [goalId],
  );
  return rows.flatMap((row) => rowToEntry(row) ?? []);
}

/**
 * The delete guard in SQL: the Goal is `live`, no Scheduled Entry was linked to it after the read,
 * and every Entry read is still Scheduled on it. Both Entry checks stay true while the batch
 * removes the Entries read, so the Goal row (removed last) still passes.
 */
function goalGuard(goalId: GoalId, ids: readonly string[], live: SqlFragment): SqlFragment {
  const notIn = ids.length === 0 ? '' : ` AND id NOT IN (${placeholders(ids.length)})`;
  return joinFragments(
    [
      live,
      {
        sql: `NOT EXISTS (SELECT 1 FROM entries
          WHERE goal_id = ? AND status = 'scheduled'${notIn})`,
        params: [goalId, ...ids],
      },
      ...(ids.length === 0
        ? []
        : [
            {
              sql: `NOT EXISTS (SELECT 1 FROM entries WHERE id IN (${placeholders(ids.length)})
                AND (status <> 'scheduled' OR goal_id IS NOT ?))`,
              params: [...ids, goalId],
            },
          ]),
    ],
    ' AND ',
  );
}

/**
 * One batch: the Goal and its Scheduled Entries move to Recently Deleted with a Delete Marker each
 * (stamped in SQL). Posted and Skipped Entries stay and keep their link. It writes nothing when the
 * Goal is already gone (or `live` does not hold), or when its Scheduled Entries changed since the
 * read (`useGuardedDelete` then plans once more from fresh reads).
 */
export function deleteGoalStatements(
  goal: Goal,
  scheduled: readonly Entry[],
  now: UtcMillis,
  groupId: string,
  live: SqlFragment = { sql: 'EXISTS (SELECT 1 FROM goals WHERE id = ?)', params: [goal.id] },
): Statement[] {
  const guard = goalGuard(
    goal.id,
    scheduled.map((entry) => entry.id),
    live,
  );
  const bundle = buildDeleteBundle([{ type: 'goal', goal, entries: scheduled }], now, groupId);
  return guardedBundleStatements(bundle, guard, now);
}

/** Reads a Goal with its Scheduled Entries and plans its delete; null when it is already gone. */
export async function planDeleteGoal(
  client: ReadClient,
  goalId: GoalId,
  now: UtcMillis,
  groupId: string,
): Promise<Statement[] | null> {
  const unchanged = await unchangedSinceNow(client, 'goals', goalId);
  const goal = await getGoal(client, goalId);
  if (goal === null) return null;
  const scheduled = await listGoalScheduledEntries(client, goalId);
  return deleteGoalStatements(goal, scheduled, now, groupId, unchanged);
}
