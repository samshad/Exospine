import { type Entry, type ItemPayload } from '@/domain';

import type { SqlValue } from '../client/db-client';
import { GOAL_COLUMN_KINDS, goalSnapshot, rowToGoal } from './goal-row';
import type { Json } from '@/shared/lib/json-guards';
import { rowWithEntriesFromJson, rowWithEntriesJson } from './row-snapshot';

type GoalPayload = Extract<ItemPayload, { type: 'goal' }>;

/**
 * The text kept in `rows_json` for a Goal item. `entryRows` are the Entries as stored `entries`
 * rows, made by the Entry payload code that owns that format.
 */
export function goalPayloadToJson(
  payload: GoalPayload,
  entryRows: readonly Record<string, SqlValue>[],
): string {
  return rowWithEntriesJson('goal', goalSnapshot(payload.goal), entryRows);
}

/** The Goal payload kept in `rows_json`; null when the Goal or its Entries (`entries`) are unreadable. */
export function goalPayloadFromJson(value: Json, entries: Entry[] | null): GoalPayload | null {
  const found = rowWithEntriesFromJson(GOAL_COLUMN_KINDS, rowToGoal, value.goal, entries);
  return found === null ? null : { type: 'goal', goal: found.item, entries: found.entries };
}
