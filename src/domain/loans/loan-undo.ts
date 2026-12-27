import type { UtcMillis } from '../dates/instant';
import type { Entry, EntryId } from '../entries/entry';
import { nextStamp } from '../recently-deleted/restore-stamp';
import type { InstallmentChange } from './installment-changes';
import { trimmedInstallments } from './installment-excess';
import type { Loan } from './loan';
import { paymentCategoryFor } from './loan-account';

/** What a written Loan action needs to be taken back: its rows, the stamps it wrote, the old rows. */
export interface LoanUndo {
  /** Rows the action made (payment, forgiveness, more row, new Installments), as written. */
  readonly created: readonly { id: EntryId; updatedAt: UtcMillis }[];
  /** Installments it changed, with the stamp the write gave them. */
  readonly changed: readonly { id: EntryId; updatedAt: UtcMillis }[];
  /** Installments it changed or removed, as they were: what Undo puts back. */
  readonly before: readonly Entry[];
  /** The ids of the removed ones (a part of `before`), which must still be gone. */
  readonly removed: readonly EntryId[];
}

/**
 * The Undo record of a Loan action written at `now` (story 88): `changedBefore` and `removed` are
 * the Installments before the write; changed ones get the stamp `nextStamp` gives (the SQL
 * `SET_STAMP` rule), `created` are the rows as written.
 */
export function loanUndoOf(
  input: {
    created: readonly Pick<Entry, 'id' | 'updatedAt'>[];
    changedBefore: readonly Entry[];
    removed: readonly Entry[];
  },
  now: UtcMillis,
): LoanUndo {
  return {
    created: input.created.map(({ id, updatedAt }) => ({ id, updatedAt })),
    changed: input.changedBefore.map((row) => ({
      id: row.id,
      updatedAt: nextStamp(now, row.updatedAt),
    })),
    before: [...input.changedBefore, ...input.removed],
    removed: input.removed.map((row) => row.id),
  };
}

/** `already-undone`: what the action made is gone. `changed`: a row moved on since (02 §4.8.9). */
export type LoanUndoRefusal = 'already-undone' | 'changed';

const UNDO_REFUSED: Readonly<Record<LoanUndoRefusal, string>> = {
  'already-undone': "Couldn't undo. It was already undone.",
  changed: "Couldn't undo. A row changed since.",
};

export function loanUndoRefusedText(reason: LoanUndoRefusal): string {
  return UNDO_REFUSED[reason];
}

/**
 * Why a Loan action cannot be undone now, or null (stories 88, 89). `current` holds the stored
 * row, or null when absent, of each `created` entry, then each `changed` entry, then each
 * `removed` id, in that order. Every created row gone is `already-undone`; otherwise a created or
 * changed row missing or at another stamp, or a removed row back, is `changed`.
 */
export function checkLoanUndo(
  undo: LoanUndo,
  current: readonly (Pick<Entry, 'id' | 'updatedAt'> | null)[],
): LoanUndoRefusal | null {
  const made = undo.created.length;
  const stored = current.slice(0, made);
  if (made > 0 && stored.length === made && stored.every((row) => row === null)) {
    return 'already-undone';
  }
  const kept = [...undo.created, ...undo.changed];
  const intact =
    current.length === kept.length + undo.removed.length &&
    kept.every((row, index) => {
      const now = current[index];
      return now?.id === row.id && now.updatedAt === row.updatedAt;
    }) &&
    current.slice(kept.length).every((row) => row === null);
  return intact ? null : 'changed';
}

/** An Undo as the payment plan can take it: what it puts back, and what gives way beside that. */
export interface UndoWithinPlan {
  /** The Undo without what there is no room for: a row it puts back can be smaller or stay away. */
  readonly back: LoanUndo;
  /** Stored Installments the Undo does not write back, which lose a part or all of it. */
  readonly trims: readonly InstallmentChange[];
}

/**
 * The Undo of an earlier action, after a later one, may not make more wait beyond what is left than
 * does now (#663, #700): the last Installments give way. `stored` are the Entries of the Loan now.
 */
export function undoWithinPlan(
  loan: Loan,
  stored: readonly Entry[],
  undo: LoanUndo,
): UndoWithinPlan {
  const made = new Set<string>(undo.created.map(({ id }) => id));
  const removed = new Set<string>(undo.removed);
  const was = new Map<string, Entry>(undo.before.map((row) => [row.id, row]));
  // Of two Installments due on one day, the later written one is trimmed first.
  const inOrder = (rows: readonly Entry[]) => [...rows].sort((a, b) => a.createdAt - b.createdAt);
  const after = [
    ...stored
      .filter(({ id }) => !made.has(id))
      .map((row) => {
        const { amount, loanInterestAmount, categoryId, subcategoryId } = was.get(row.id) ?? row;
        return { ...row, amount, loanInterestAmount, categoryId, subcategoryId };
      }),
    ...undo.before.filter(({ id }) => removed.has(id)),
  ];
  const changes = trimmedInstallments(loan, inOrder(stored), inOrder(after));
  const byId = new Map<string, InstallmentChange>(changes.map((change) => [change.id, change]));
  const stays = ({ id }: { id: EntryId }) => byId.get(id)?.amount !== null;
  /** A row the Undo writes back, smaller when it was trimmed on its way. */
  const fitted = (row: Entry): Entry => {
    const change = byId.get(row.id);
    if (change === undefined || change.amount === null) return row;
    const { amount, interest } = change;
    const categoryId = paymentCategoryFor(loan, interest);
    const subcategoryId = categoryId === row.categoryId ? row.subcategoryId : null;
    return { ...row, amount, loanInterestAmount: interest, categoryId, subcategoryId };
  };
  const back: LoanUndo = {
    created: undo.created,
    changed: undo.changed.filter(stays),
    before: undo.before.filter(stays).map(fitted),
    removed: undo.removed.filter((id) => stays({ id })),
  };
  const written = new Set<string>([...back.changed.map(({ id }) => id), ...undo.removed]);
  return { back, trims: changes.filter(({ id }) => !written.has(id)) };
}
