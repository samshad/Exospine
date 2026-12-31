import {
  type BulkEditPick,
  type SelectionRow,
  useAccounts,
  useBooks,
  useBulkEdit,
  useSaveState,
  useSelectionRows,
  useUndoBulkEdit,
} from '@/db';
import type { BookId, BulkAction } from '@/domain';
import { toast } from 'sonner';

import { planRows } from '../model/bulk-plan-rows';
import {
  BULK_MOVE_FAILED_TEXT,
  firstBookId,
  moveTargets,
  movedText,
  targetsHint,
} from '../model/bulk-move';
import type { BulkAccountDialogData, BulkBookDialogData } from '../model/bulk-move-dialog';
import type { Selection } from '@/domain';
import type { SelectionActions } from '@/domain';
import { useBulkFlow } from '@/components/domain/selection/use-bulk-flow';
import { allGone, type TickedPress } from '@/components/domain/selection/use-ticked-press';
import { heldBack } from '@/components/domain/held-entries';

interface Moving {
  readonly what: Extract<BulkAction, 'account' | 'book'>;
  readonly rows: readonly SelectionRow[];
}

/**
 * Account and Book in the Selection bar: the dialog snapshots the rows read for the press (their stamps
 * guard the write), `useBulkEdit` writes, the toast hangs off the promise with Undo, and the
 * selection clears when something changed (D12, D20).
 */
export function useBulkMoveAction(
  selection: Selection,
  press: TickedPress<SelectionRow>,
  viewedBookId: BookId | null,
): {
  actions: SelectionActions;
  accountHint: string | null;
  saving: boolean;
  accountDialog: BulkAccountDialogData | null;
  bookDialog: BulkBookDialogData | null;
} {
  const accounts = useAccounts().data ?? [];
  const books = useBooks().data ?? [];
  const bulkEdit = useBulkEdit();
  const undoEdit = useUndoBulkEdit();
  const live = useSelectionRows(selection.keys).data ?? [];
  const flow = useBulkFlow<Moving>(selection, bulkEdit.isPending);
  const moving = flow.picked;
  const save = useSaveState();
  const held = (rows: readonly SelectionRow[]) =>
    heldBack(
      rows.map((row) => row.entry),
      save,
    );

  const open = (what: Moving['what']) => () => {
    press(BULK_MOVE_FAILED_TEXT, (rows, gone) => {
      if (allGone(rows, gone) || held(rows)) return;
      const plan = planRows(what, rows, accounts);
      // The hint that disables Account is unknown until the rows are read.
      const hint = what === 'account' ? targetsHint('move', plan, accounts) : null;
      if (hint !== null) {
        toast.warning(hint);
        return;
      }
      flow.open(plan, { what, rows }, gone);
    });
  };

  const write = (pick: BulkEditPick, name: string) => {
    if (bulkEdit.isPending || moving === null || held(moving.rows)) return;
    flow.finish(() => bulkEdit.mutateAsync({ rows: moving.rows, pick }), {
      doneText: (count, skipped, rebooked) => movedText(count, name, skipped, rebooked),
      undo: (token) => undoEdit.mutateAsync(token),
      failedText: BULK_MOVE_FAILED_TEXT,
    });
  };

  const plan = moving === null ? null : planRows(moving.what, moving.rows, accounts);
  const base =
    plan === null
      ? null
      : {
          eligible: plan.eligible.length,
          selected: selection.keys.length,
          saving: bulkEdit.isPending,
        };
  const currency = plan?.currencies[0];
  const accountDialog: BulkAccountDialogData | null =
    moving?.what === 'account' && plan !== null && base !== null && currency !== undefined
      ? {
          ...base,
          currency,
          targets: moveTargets(plan.eligible, currency, accounts),
          onMove: (accountId) => {
            write(
              { action: 'account', accountId, viewedBookId },
              accounts.find((a) => a.id === accountId)?.name ?? '',
            );
          },
          onCancel: flow.cancel,
        }
      : null;
  const bookDialog: BulkBookDialogData | null =
    moving?.what === 'book' && plan !== null && base !== null
      ? {
          ...base,
          books,
          initialBookId: firstBookId(plan.eligible, books),
          onMove: (bookId) => {
            write({ action: 'book', bookId }, books.find((b) => b.id === bookId)?.name ?? '');
          },
          onCancel: flow.cancel,
        }
      : null;
  return {
    actions: { account: open('account'), book: open('book') },
    accountHint: targetsHint('move', planRows('account', live, accounts), accounts),
    saving: bulkEdit.isPending,
    accountDialog,
    bookDialog,
  };
}
