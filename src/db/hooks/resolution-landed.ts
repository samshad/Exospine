import {
  type Entry,
  type EntryId,
  nextIdOf,
  nextStamp,
  parseEntryId,
  type ResolutionPlan,
  type ResolutionUndo,
  type UtcMillis,
} from '@/domain';

import type { ReadClient } from '../client/db-client';
import { getEntry } from '../repositories/entries-repository';
import { readMarkerTimes } from '../repositories/loan-guards';

/**
 * What became of one planned payment or skip. `landed`: it is stored. `waits`: nothing of it was
 * stored and every row still waits. `other`: anything else (settled, gone, half and half, or the
 * next bill is there).
 */
export type ResolutionOutcome = 'landed' | 'waits' | 'other';

/** The stored row of each id, in the order given; null for a missing one. */
export const storedRows = (
  client: ReadClient,
  ids: readonly EntryId[],
): Promise<(Entry | null)[]> => Promise.all(ids.map((id) => getEntry(client, id)));

/** The status of a row that was paid or skipped, if any of these was. */
export function settledAs(stored: readonly (Entry | null)[]): 'posted' | 'skipped' | undefined {
  const status = stored.find((row) => row !== null && row.status !== 'scheduled')?.status;
  return status === 'posted' || status === 'skipped' ? status : undefined;
}

/** `at least` the planned stamp: a clock that is behind stores a higher one. */
function landedAs(stored: Entry | null, planned: Entry | undefined): boolean {
  if (stored === null || planned === undefined) return false;
  return (
    stored.status === planned.status &&
    stored.occurredOn === planned.occurredOn &&
    stored.updatedAt >= planned.updatedAt
  );
}

/** The next ids of this plan, and the ids worked out from its rows. */
function nextIdsOf({ before, next }: ResolutionPlan): EntryId[] {
  const workedOut = before.flatMap((row) => {
    const id = parseEntryId(nextIdOf(row.id) ?? '');
    return id.ok ? [id.value] : [];
  });
  return [...new Set([...next.map((row) => row.id), ...workedOut])];
}

async function outcomeOf(client: ReadClient, plan: ResolutionPlan): Promise<ResolutionOutcome> {
  const stored = await storedRows(
    client,
    plan.before.map((row) => row.id),
  );
  if (stored.every((row, index) => landedAs(row, plan.rows[index]))) return 'landed';
  if (!stored.every((row) => row?.status === 'scheduled')) return 'other';
  const ids = nextIdsOf(plan);
  const [next, markers] = await Promise.all([
    storedRows(client, ids),
    readMarkerTimes(client, ids),
  ]);
  if (next.some((row) => row !== null)) return 'other';
  // A marker at or after the planned stamp is an Undo: never make that payment again.
  const stamp = Math.min(...plan.rows.map((row) => row.updatedAt));
  return [...markers.values()].some((at) => at >= stamp) ? 'other' : 'waits';
}

/** Reads what became of each plan after its write, in the order given. Writes nothing. */
export function readResolutionOutcomes(
  client: ReadClient,
  plans: readonly ResolutionPlan[],
): Promise<ResolutionOutcome[]> {
  return Promise.all(plans.map((plan) => outcomeOf(client, plan)));
}

async function undoLanded(
  client: ReadClient,
  { written, next }: ResolutionUndo,
  now: UtcMillis,
): Promise<boolean> {
  const [stored, markers] = await Promise.all([
    storedRows(
      client,
      written.map((row) => row.id),
    ),
    readMarkerTimes(
      client,
      next.map((row) => row.id),
    ),
  ]);
  const waitsAgain = written.every(({ updatedAt }, index) => {
    const row = stored[index];
    return row?.status === 'scheduled' && row.updatedAt >= nextStamp(now, updatedAt);
  });
  const removed = next.every(({ id, updatedAt }) => {
    const at = markers.get(id);
    return at !== undefined && at >= nextStamp(now, updatedAt);
  });
  return waitsAgain && removed;
}

/** Reads whether each Undo, written as planned at `now`, is stored, in the order given. */
export function readUndoLanded(
  client: ReadClient,
  undos: readonly ResolutionUndo[],
  now: UtcMillis,
): Promise<boolean[]> {
  return Promise.all(undos.map((undo) => undoLanded(client, undo, now)));
}
