import { isOnClosedAccount } from '../accounts/account-guards';
import type { Account } from '../accounts/account';
import type { UtcMillis } from '../dates/instant';
import type { Entry, EntryId } from '../entries/entry';
import { nextStamp } from '../recently-deleted/restore-stamp';
import type { ResolutionPlan } from './resolution';
import type { UndoRefusal } from './resolution-texts';

/** What a written resolution needs to be taken back: the rows before, the stamps it wrote, the next rows it made. */
export interface ResolutionUndo {
  readonly before: readonly Entry[];
  readonly written: readonly { id: EntryId; updatedAt: UtcMillis }[];
  readonly next: readonly { id: EntryId; updatedAt: UtcMillis }[];
}

/**
 * The Undo record of `plan` as it is written: each paid row's stamp through `nextStamp` (the SQL
 * `SET_STAMP` rule), each next row's as planned.
 */
export function undoOf(plan: ResolutionPlan): ResolutionUndo {
  return {
    before: plan.before,
    written: plan.before.map((row, index) => ({
      id: row.id,
      updatedAt: nextStamp(plan.rows[index]?.updatedAt ?? row.updatedAt, row.updatedAt),
    })),
    next: plan.next.map((row) => ({ id: row.id, updatedAt: row.updatedAt })),
  };
}

const REFUSAL_ORDER: readonly UndoRefusal[] = ['changed', 'account-closed', 'next-has-links'];

/**
 * Why a resolution cannot be undone now, or null (02 §4.10.5). `current` holds the stored row of
 * each `written` entry, then of each `next` id, in that order. Checked in order: a row or next row
 * missing or at another stamp is `changed`; an Account now closed is `account-closed`;
 * `nextHasLinks` (attachments or Needs Attention on the next one) is `next-has-links`. A link
 * stamps its Entry, so with `nextHasLinks` a stored next row at another stamp is not `changed`.
 */
export function checkUndo(
  undo: ResolutionUndo,
  current: readonly (Entry | null)[],
  ctx: { accounts: readonly Account[]; nextHasLinks: boolean },
): UndoRefusal | null {
  const wanted = [...undo.written, ...undo.next];
  const unchanged =
    current.length === wanted.length &&
    wanted.every((row, index) => {
      const stored = current[index];
      if (stored?.id !== row.id) return false;
      const isLinkedNext = ctx.nextHasLinks && index >= undo.written.length;
      return isLinkedNext || stored.updatedAt === row.updatedAt;
    });
  if (!unchanged) return 'changed';
  if (undo.before.some((row) => isOnClosedAccount(row, ctx.accounts))) return 'account-closed';
  return ctx.nextHasLinks ? 'next-has-links' : null;
}

/** The outcome of a batch Undo: how many were undone and how many were refused, by reason (ADR 0019). */
export function countUndo(results: readonly (UndoRefusal | null)[]): {
  undone: number;
  refused: readonly { reason: UndoRefusal; count: number }[];
} {
  const refused = REFUSAL_ORDER.map((reason) => ({
    reason,
    count: results.filter((result) => result === reason).length,
  })).filter((item) => item.count > 0);
  return { undone: results.filter((result) => result === null).length, refused };
}
