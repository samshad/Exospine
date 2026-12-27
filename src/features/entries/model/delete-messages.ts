import { loanRefusedText, type LoanUndoReason } from '@/domain';

/** Toast texts for deleting from the editor; the Undo window itself is `UNDO_WINDOW_MS`. */
export const deletedText = (kind: 'entry' | 'transfer') =>
  kind === 'entry' ? 'Entry deleted' : 'Transfer deleted';

export const deleteFailedText = 'Could not delete this entry.';

export const undoFailedText = "Couldn't undo. The entries are in Recently Deleted.";

/** Why an Undo of `items` deleted items was refused for a Loan row; nothing came back. */
export function loanUndoRefusedText(reason: LoanUndoReason, items: number): string {
  if (reason === 'loan-in-recently-deleted') {
    const what = items === 1 ? 'both' : 'the loan and the entries';
    return `The loan is in Recently Deleted too. Restore ${what} there.`;
  }
  const where =
    items === 1 ? 'It is still in Recently Deleted.' : 'The entries are still in Recently Deleted.';
  return `${loanRefusedText(reason, items)} ${where}`;
}
