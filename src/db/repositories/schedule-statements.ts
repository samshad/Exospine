import {
  dueDateOf,
  type Entry,
  type EntryId,
  nextStamp,
  type ResolutionPlan,
  type ResolutionUndo,
  type UtcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { insertEntryWhenStatement, updateEntryEditorFieldsStatement } from './entries-repository';
import { ENTRY_EDIT_COLUMNS, type EntryEditField, type EntryEditFields } from './entry-columns';
import { gated } from './guarded-delete-statements';
import { notDeletedSince } from './loan-guards';
import { guardedMarkerStatement } from './marker-statements';
import { DUE_DATE, placeholders, type SqlFragment, WAITING, wherePart } from './sql-fragment';

/** The rows as ids, and a guard that holds only while every one is still waiting (status scheduled). */
export function stillWaiting(ids: readonly string[]): SqlFragment {
  return {
    sql: `(SELECT COUNT(*) FROM entries WHERE ${WAITING} AND id IN (${placeholders(ids.length)})) = ?`,
    params: [...ids, ids.length],
  };
}

/**
 * A guard that holds only while every row is still due on the day it was read, for the amount it
 * was read with. A plan writes that same day as the Due date (`RESOLUTION_FIELDS`) and no amount,
 * so the guard stays true through the statements of its own write: it can sit on each of them,
 * and both halves of a Transfer are paid or neither.
 */
function stillDueAsRead(rows: readonly Entry[]): SqlFragment {
  return wherePart(
    ...rows.map((row) => ({
      sql: `EXISTS (SELECT 1 FROM entries e WHERE e.id = ? AND ${DUE_DATE} = ? AND e.amount = ?)`,
      params: [row.id, dueDateOf(row), row.amount],
    })),
  );
}

/**
 * A guard that holds only while no waiting row is stamped above what this plan gives it. An Undo
 * stores the row waiting with a higher stamp, so the same write sent again after it does nothing,
 * also when the plan makes no next row. A half this plan has just paid no longer waits, so it does
 * not hold back the other half of its Transfer.
 */
function notStampedSince({ before, rows }: ResolutionPlan): SqlFragment {
  return wherePart(
    ...before.map((row, index) => ({
      sql: `NOT EXISTS (SELECT 1 FROM entries WHERE ${WAITING} AND id = ? AND updated_at > ?)`,
      params: [row.id, nextStamp(rows[index]?.updatedAt ?? row.updatedAt, row.updatedAt)],
    })),
  );
}

/**
 * A pressed plan with every written row stamped `now`. An Auto-pay plan is never stamped here: its
 * stamps come from its source rows (`planResolution`).
 */
export function stampPlan(plan: ResolutionPlan, now: UtcMillis): ResolutionPlan {
  const stamp = (row: Entry): Entry => ({ ...row, updatedAt: now });
  return { before: plan.before, rows: plan.rows.map(stamp), next: plan.next.map(stamp) };
}

/**
 * One Pay or Skip, edits and next occurrence in one write (Q11), guarded in SQL: each next row is
 * inserted only while its source row is still waiting, then each row is updated only while it is
 * still waiting. A row settled elsewhere since the read gets neither, and writes nothing. `fields`
 * is everything the write sets, so a column changed elsewhere since is never overwritten. Once the
 * resolution was taken back (Undo), the same write sent again does nothing.
 *
 * `onlyIfDueAsRead` is for a write nobody pressed (Auto-pay): it may be sent long after the read,
 * so a row moved to another day, or given another amount, meanwhile leaves the whole plan
 * unwritten.
 */
export function resolutionStatements(
  plan: ResolutionPlan,
  fields: EntryEditFields,
  { onlyIfDueAsRead = false }: { readonly onlyIfDueAsRead?: boolean } = {},
): Statement[] {
  const due = onlyIfDueAsRead ? stillDueAsRead(plan.before) : null;
  const unstamped = notStampedSince(plan);
  const waits = (id: EntryId) =>
    wherePart(stillWaiting([id]), due, unstamped, ...plan.next.map(notDeletedSince));
  const inserts = plan.next.flatMap((row, index) => {
    const source = plan.before[index] ?? plan.before[0];
    return source === undefined ? [] : [insertEntryWhenStatement(row, waits(source.id))];
  });
  const updates = plan.rows.map((row) =>
    gated(updateEntryEditorFieldsStatement(row, fields), waits(row.id)),
  );
  return [...inserts, ...updates];
}

const isEditField = (key: string): key is EntryEditField => key in ENTRY_EDIT_COLUMNS;

function allEditFields(): EntryEditFields | null {
  const [first, ...rest] = Object.keys(ENTRY_EDIT_COLUMNS).filter(isEditField);
  return first === undefined ? null : [first, ...rest];
}

/** Where one row stands before and after this batch touches it. */
interface Step {
  readonly before: SqlFragment;
  readonly after: SqlFragment;
}

export const atStamp = (id: EntryId, stamp: UtcMillis): SqlFragment => ({
  sql: 'EXISTS (SELECT 1 FROM entries WHERE id = ? AND ? = updated_at)',
  params: [id, stamp],
});

/**
 * Every row the Undo touches: still as written, or already handled by an earlier statement of it.
 * A handled row also waits again: when the clock is behind, a row that is still paid or skipped
 * can have the very stamp the Undo gives.
 */
function undoSteps(undo: ResolutionUndo, now: UtcMillis): Step[] {
  return [
    ...undo.written.map((row) => ({
      before: atStamp(row.id, row.updatedAt),
      after: wherePart(stillWaiting([row.id]), atStamp(row.id, nextStamp(now, row.updatedAt))),
    })),
    ...undo.next.map(({ id, updatedAt }) => ({
      before: atStamp(id, updatedAt),
      after: { sql: 'NOT EXISTS (SELECT 1 FROM entries WHERE id = ?)', params: [id] },
    })),
  ];
}

/** The condition for the statement at `index`: rows before it are done, the rest still as written. */
function guardAt(steps: readonly Step[], index: number): SqlFragment {
  const parts = steps.map((step, at) => (at < index ? step.after : step.before));
  return {
    sql: parts.map((part) => part.sql).join(' AND ') || '1',
    params: parts.flatMap((part) => part.params),
  };
}

/**
 * Takes one resolution back, all or nothing, guarded in SQL: each `before` row is written back and
 * each next row removed (with a Delete Marker) only while every row of it is unchanged since the
 * resolution wrote it, so an Entry edited or paid elsewhere since leaves the whole Undo unwritten.
 */
export function undoResolutionStatements(undo: ResolutionUndo, now: UtcMillis): Statement[] {
  const fields = allEditFields();
  if (fields === null) return [];
  const steps = undoSteps(undo, now);
  const restores = undo.before.map((row, index) =>
    gated(
      updateEntryEditorFieldsStatement({ ...row, updatedAt: now }, fields),
      guardAt(steps, index),
    ),
  );
  const removals = undo.next.flatMap(({ id }, offset): Statement[] => {
    const guard = guardAt(steps, undo.written.length + offset);
    return [
      guardedMarkerStatement(
        { id: `undo-resolution:entries:${id}`, tableName: 'entries', rowId: id },
        now,
        `FROM entries WHERE id = ? AND (${guard.sql})`,
        [id, ...guard.params],
      ),
      {
        sql: `DELETE FROM entries WHERE id = ? AND (${guard.sql})`,
        params: [id, ...guard.params],
      },
    ];
  });
  return [...restores, ...removals];
}
