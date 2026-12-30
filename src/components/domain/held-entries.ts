import {
  type Entry,
  type EntryId,
  isInstallment,
  type LoanId,
  type LoanUndo,
  parseLoanId,
  type ResolutionUndo,
} from '@/domain';
import { createHeldSaves } from '@/shared/hooks/use-held-saves';
import { createElement } from 'react';
import { toast } from 'sonner';

import { heldLoanActions } from './held-loan-actions';
import { UnsavedLine } from './UnsavedLine';

/**
 * Stored Entries (both halves of a Transfer) whose Save, Mark paid, Receive, Skip or Delete from an
 * editor is not surely settled (#663). An editor of the same Entry opened meanwhile waits for it, and
 * so do Pay now, Skip and Pay all due in the lists: their write would replace the kept one.
 * Lifetime: from the press until the write settles; module-level so it outlives the editor.
 */
export const heldEntries = createHeldSaves<EntryId>();

/**
 * Recently Deleted items, by id, that a write still on its way puts back as they were: a deleted
 * Goal gets back the Entries that the close of an Account took from it (#700).
 */
export const heldBinItems = createHeldSaves<string>();

/** Holds these stored Entries until their write is surely settled. */
export function holdEntryIds<T>(ids: readonly EntryId[], write: Promise<T>): Promise<T> {
  return heldEntries.hold(ids, write);
}

/** `holdEntryIds` for rows at hand. */
export function holdEntries<T>(rows: readonly Entry[], write: Promise<T>): Promise<T> {
  return holdEntryIds(
    rows.map((row) => row.id),
    write,
  );
}

/**
 * Holds what an Undo of Mark paid, Receive or Skip writes: the rows it puts back and the next
 * occurrences it takes away. An editor of one would else write the paid values over it.
 */
export function holdUndone<T>(undos: readonly ResolutionUndo[], write: Promise<T>): Promise<T> {
  return holdEntryIds(
    undos.flatMap((undo) => [...undo.written, ...undo.next].map((row) => row.id)),
    write,
  );
}

/**
 * Holds the Loan and every row that the Undo of a Loan action writes: taken away, changed or put
 * back (#700). The editors and the Loan's dialogs wait, and runs leave the Loan out.
 */
export function holdLoanUndo<T>(loanId: LoanId, undo: LoanUndo, write: Promise<T>): Promise<T> {
  const rows = [...undo.created, ...undo.changed, ...undo.before].map((row) => row.id);
  return heldEntries.hold(
    [...new Set([...rows, ...undo.removed])],
    heldLoanActions.hold([`pay:${loanId}`, `more:${loanId}`], write),
  );
}

/** Whether a write of one of these rows is still held; ask it at the press. */
export function holdsEntries(rows: readonly Entry[]): boolean {
  return heldEntries.holdsAny(rows.map((row) => row.id));
}

/**
 * Asked at the press of a bulk action: true when a ticked Entry is still held, so that nothing is
 * written and the selection stays (#700). The action would else write the row as it was before the
 * held change. It says so only once a save has failed and is being tried again.
 */
export function heldBack(
  rows: readonly Entry[],
  save: { readonly failedSinceIdle: boolean; readonly unsavedCount: number },
  binItemIds: readonly string[] = [],
): boolean {
  if (!holdsEntries(rows) && !heldBinItems.holdsAny(binItemIds)) return false;
  if (save.failedSinceIdle) {
    toast.warning(createElement(UnsavedLine, { count: save.unsavedCount }));
  }
  return true;
}

/** Whether a write of this Installment, or any payment of its Loan, is still held. */
function holdsInstallment(row: Entry): boolean {
  const loan = row.loanId === null ? null : parseLoanId(row.loanId);
  if (loan?.ok === true && heldLoanActions.holdsAny([`pay:${loan.value}`])) return true;
  return holdsEntries([row]);
}

/**
 * The Installments of `waiting` that a run (Pay all due, Auto-pay) leaves alone for now: every one
 * of a Loan with a held write. A payment of the next one could leave the held one too little to
 * pay, or no Installment to take its difference. Ask it again before each payment.
 */
export function heldInstallments(waiting: readonly Entry[]): ReadonlySet<EntryId> {
  const rows = waiting.filter(isInstallment);
  const loans = new Set(rows.filter(holdsInstallment).map((row) => row.loanId));
  return new Set(rows.filter((row) => loans.has(row.loanId)).map((row) => row.id));
}

/**
 * What a run (Pay all due, Auto-pay) is given: whom to leave alone, and where each of its payments
 * is held, one at a time, so that the Loan's own dialog waits for one the Save Tracker kept.
 */
export const runHolds = {
  among: heldInstallments,
  hold: <T>(loanId: LoanId, write: Promise<T>): Promise<T> =>
    heldLoanActions.hold([`pay:${loanId}`], write),
};
