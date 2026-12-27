import { holdEntries } from '@/components/domain/held-entries';
import { holdPaymentsOf } from '@/components/domain/held-payments';
import { useDeleteEntry, useDeleteTransfer } from '@/db';
import { useReadTaxPaidAgain } from '@/db/tax';
import { type Account, type Category, type Entry, OTHER_ACCOUNT_NAME } from '@/domain';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { toastIfNotKept } from '@/shared/lib/retrying-save';

import { deleteFailedText, deletedText } from '../model/delete-messages';
import type { AskFiled } from './save-flow';
import { useUndoGroupToast } from './use-undo-group-toast';

/**
 * Delete has no confirm of its own, and unsaved edits are dropped without "Discard changes?"
 * (ADR 0017); only a Covered Entry asks first (`useDeleteEntryAction`). The session closes the
 * editor first, then runs the write under its guard. The Undo toast hangs off the promise, not
 * a per-call callback, so it shows and Undo works after the editor has unmounted. The rows are held
 * until it is settled: a Save of an editor opened again would replace a kept delete. So is the
 * filing of a tax payment (#706).
 */
function useDeleteRunner(run: EditorSession['run']) {
  const showUndo = useUndoGroupToast();
  const readPaid = useReadTaxPaidAgain();
  return (rows: readonly Entry[], write: () => Promise<string>, kind: 'entry' | 'transfer') => {
    run(
      () => holdPaymentsOf(rows, holdEntries(rows, write()), readPaid),
      (groupId) => {
        showUndo(deletedText(kind), groupId, rows);
      },
      (error) => {
        toastIfNotKept(error, deleteFailedText);
      },
      { close: 'before' },
    );
  };
}

/**
 * Delete for a saved Standard Entry or Balance Correction. When the saved Entry is on a filed
 * return it asks before the editor closes; "Go back" leaves the editor as it is (ADR 0046).
 */
export function useDeleteEntryAction(
  run: EditorSession['run'],
  entry: Entry | null,
  categories: readonly Category[],
  askFiled: AskFiled,
) {
  const deleteEntry = useDeleteEntry();
  const runDelete = useDeleteRunner(run);
  return () => {
    if (entry === null) return;
    const categoryName = categories.find((c) => c.id === entry.categoryId)?.name ?? null;
    const remove = () => {
      runDelete([entry], () => deleteEntry.mutateAsync({ entry, categoryName }), 'entry');
    };
    const asked = askFiled('delete', [entry], []);
    if (asked === null) {
      remove();
      return;
    }
    void asked.then((yes) => {
      if (yes) remove();
    });
  };
}

/** Delete for a saved Transfer: both halves, or the one left (D7). */
export function useDeleteTransferAction(
  run: EditorSession['run'],
  halves: readonly [Entry] | readonly [Entry, Entry] | null,
  accounts: readonly Account[],
) {
  const deleteTransfer = useDeleteTransfer();
  const runDelete = useDeleteRunner(run);
  return () => {
    if (halves === null) return;
    const name = (entry: Entry | undefined) =>
      accounts.find((a) => a.id === entry?.accountId)?.name ?? OTHER_ACCOUNT_NAME;
    const [first, second] = halves;
    const fromName = name(first.direction === 'outflow' ? first : second);
    const toName = name(first.direction === 'inflow' ? first : second);
    runDelete(halves, () => deleteTransfer.mutateAsync({ halves, fromName, toName }), 'transfer');
  };
}
