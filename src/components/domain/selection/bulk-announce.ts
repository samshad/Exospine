import { showUndoToast } from '@/shared/lib/undo-toast';
import { toast } from 'sonner';

import { type BulkWriteSkip, type EntryId, nothingChangedText, type Rebooked } from '@/domain';

import { holdEntryIds } from '../held-entries';

/** Edit and Copy Undo failed, or some rows changed since (D2, D16). */
export const editUndoFailedText = "Couldn't undo. Some entries changed since.";

type Rows = readonly { readonly id: EntryId }[];

/** What the Undo of a bulk action writes: the edited rows, or the copies it takes away. */
export type BulkWritten = { readonly rows: Rows } | { readonly copies: Rows };

export interface BulkOutcome<Token> {
  readonly token: Token | null;
  readonly done: { readonly entries: number };
  readonly skipped: readonly BulkWriteSkip[];
  readonly rebooked?: Rebooked | null;
}

/**
 * The toast after a bulk Category, Account, Book or Copy write: "Nothing changed." with the skip lines, or
 * the done text with a 5-second Undo (none when the rows already held the pick). Undo fails with
 * the shared text when any row changed since. What the Undo writes is held until it is surely
 * settled, so that no editor or bulk action writes over it (#700).
 */
export function announceBulk<Token extends BulkWritten>(
  outcome: BulkOutcome<Token>,
  doneText: (count: number, skipped: readonly BulkWriteSkip[], rebooked: Rebooked | null) => string,
  undo: (token: Token) => Promise<{ left: number }>,
): void {
  const { token, done, skipped } = outcome;
  if (done.entries === 0) {
    toast.warning(nothingChangedText(skipped));
    return;
  }
  const text = doneText(done.entries, skipped, outcome.rebooked ?? null);
  if (token === null) {
    toast(text);
    return;
  }
  showUndoToast(text, {
    undo: () => {
      const written = 'rows' in token ? token.rows : token.copies;
      const ids = written.map((row) => row.id);
      return holdEntryIds(ids, undo(token)).then(({ left }) => {
        if (left > 0) throw new Error('changed since');
      });
    },
    failedMessage: editUndoFailedText,
  });
}
