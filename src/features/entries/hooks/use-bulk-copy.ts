import {
  type BulkCopyInput,
  type BulkCopyToken,
  type SelectionRow,
  useAccounts,
  useBooks,
  useBulkCopy,
  useSelectionRows,
  useUndoBulkCopy,
} from '@/db';
import {
  type Account,
  type AccountId,
  type BookId,
  copyBookName,
  defaultCopyTarget,
} from '@/domain';
import { sameMembers } from '@/shared/lib/list-sets';
import { guardEveryPress } from '@/shared/lib/second-press';
import { useEffect, useRef } from 'react';
import { toast } from 'sonner';

import { heldCopies, useCloseWhenCopied, useHeldCopy } from './held-copies';
import { BULK_COPY_FAILED_TEXT, copiedText, copyTargetsFor, targetsHint } from '../model/bulk-move';
import { planRows } from '../model/bulk-plan-rows';
import type { BulkCopyDialogData } from '../model/bulk-move-dialog';
import type { Selection } from '@/domain';
import type { SelectionActions } from '@/domain';
import { announceBulk } from '@/components/domain/selection/bulk-announce';
import { type BulkTail, useBulkFlow } from '@/components/domain/selection/use-bulk-flow';
import { allGone, type TickedPress } from '@/components/domain/selection/use-ticked-press';
import { useHeldBack } from './use-held-back';

/** One press of Copy: its toast and its selection are its own, also when another copy waits too. */
interface CopyPress extends BulkCopyInput {
  readonly name: string;
  readonly keys: readonly string[];
}

/** Names the Book the copies on an Account get, from the same viewed Book as the write. */
function useCopyBookName(accounts: readonly Account[], viewedBookId: BookId | null) {
  const books = useBooks().data ?? [];
  const viewedBook = books.find((book) => book.id === viewedBookId);
  return (targetId: AccountId) => {
    const target = accounts.find((account) => account.id === targetId);
    return target === undefined ? null : copyBookName(target, { books, viewedBook });
  };
}

/**
 * "Copy to account…" in the Selection bar: acts on the Closed Account Standard Entries only (D3),
 * in one currency, through the existing Copy dialog. The toast hangs off the promise with Undo.
 */
export function useBulkCopyAction(
  selection: Selection,
  press: TickedPress<SelectionRow>,
  viewedBookId: BookId | null,
): {
  actions: SelectionActions;
  copyHint: string | null;
  saving: boolean;
  dialog: BulkCopyDialogData | null;
} {
  const accounts = useAccounts().data ?? [];
  const bookNameOf = useCopyBookName(accounts, viewedBookId);
  const undoCopy = useUndoBulkCopy();
  const tailOf = (name: string): BulkTail<BulkCopyToken> => ({
    doneText: (count, skipped) => copiedText(count, name, skipped),
    undo: (token) => undoCopy.mutateAsync(token),
    failedText: BULK_COPY_FAILED_TEXT,
  });
  const current = useRef(selection);
  useEffect(() => {
    current.current = selection;
  }, [selection]);
  const bulkCopy = useBulkCopy<CopyPress>((outcome, _saidUnchecked, { name, keys }) => {
    // Rows selected since stay selected.
    if (sameMembers(current.current.keys, keys)) current.current.clear();
    const tail = tailOf(name);
    announceBulk(outcome, tail.doneText, tail.undo);
  });
  const live = useSelectionRows(selection.keys).data ?? [];
  const flow = useBulkFlow<readonly SelectionRow[]>(selection, bulkCopy.isPending);
  const rows = flow.picked;
  const held = useHeldBack();

  const open = () => {
    press(BULK_COPY_FAILED_TEXT, (read, gone) => {
      if (allGone(read, gone, []) || held(read)) return;
      const readPlan = planRows('copy', read, accounts);
      // The hint that disables Copy is unknown until the rows are read.
      const hint = targetsHint('copy', readPlan, accounts);
      if (hint !== null) {
        toast.warning(hint);
        return;
      }
      // No `gone`: Copy's words do not count the ticked Entries that are gone.
      flow.open(readPlan, read);
    });
  };

  const plan = rows === null ? null : planRows('copy', rows, accounts);
  const currency = plan?.currencies[0];
  const sourceIds = plan === null ? [] : plan.eligible.map((entry) => entry.id);
  const waiting = useHeldCopy(sourceIds);
  // While its first try is on its way, `flow.finish` closes the dialog that pressed.
  const firstTry = useRef(false);
  useCloseWhenCopied(sourceIds, () => {
    if (firstTry.current) return;
    flow.drop();
    guardEveryPress();
  });
  const targets = plan === null ? [] : copyTargetsFor(plan.eligible, accounts);
  const dialog: BulkCopyDialogData | null =
    rows !== null && currency !== undefined
      ? {
          targets,
          defaultId: defaultCopyTarget(targets),
          currency,
          saving: bulkCopy.isPending,
          waiting,
          bookNameOf,
          onCopy: (targetId) => {
            if (bulkCopy.isPending || heldCopies.holdsAny(sourceIds) || held(rows)) return;
            const name = accounts.find((a) => a.id === targetId)?.name ?? '';
            const write = () => {
              firstTry.current = true;
              const copying = bulkCopy.mutateAsync({
                rows,
                targetId,
                viewedBookId,
                name,
                keys: selection.keys,
              });
              // Held first, so that a copy saved at once is told of before the first try ends.
              const held = heldCopies.hold(sourceIds, copying);
              const ended = () => {
                firstTry.current = false;
              };
              held.then(ended, ended);
              return held;
            };
            flow.finish(write, tailOf(name));
          },
          onCancel: flow.cancel,
        }
      : null;
  return {
    actions: { copy: open },
    copyHint: targetsHint('copy', planRows('copy', live, accounts), accounts),
    saving: bulkCopy.isPending,
    dialog,
  };
}
