import { useDeviceToday } from '@/components/domain';
import {
  type SelectionRow,
  useAccounts,
  useBulkEdit,
  useCategories,
  useCategoryHelp,
  useUndoBulkEdit,
} from '@/db';
import { toast } from 'sonner';

import {
  BULK_CATEGORY_FAILED_TEXT,
  CATEGORY_GONE_TEXT,
  categoryChangedText,
  type CategoryPick,
  firstKind,
  isLivePick,
} from '../model/bulk-category';
import { planRows } from '../model/bulk-plan-rows';
import type { BulkCategoryDialogData } from '../model/bulk-category-dialog';
import type { Selection } from '@/domain';
import type { SelectionActions } from '@/domain';
import { useBulkFlow } from '@/components/domain/selection/use-bulk-flow';
import { allGone, type TickedPress } from '@/components/domain/selection/use-ticked-press';
import { useHeldBack } from './use-held-back';

/**
 * Category in the Selection bar: opens the dialog on the rows read for the press (their stamps guard the
 * write), writes through `useBulkEdit`, then toasts with Undo and clears the selection (D12).
 * The toast hangs off the promise, so it shows and Undo works whatever the dialog does.
 */
export function useBulkCategoryAction(
  selection: Selection,
  press: TickedPress<SelectionRow>,
): {
  actions: SelectionActions;
  saving: boolean;
  /** The dialog is asked for, and the count is still being read. */
  waiting: boolean;
  dialog: BulkCategoryDialogData | null;
} {
  const accounts = useAccounts().data ?? [];
  const categories = useCategories().data ?? [];
  const bulkEdit = useBulkEdit();
  const undoEdit = useUndoBulkEdit();
  const flow = useBulkFlow<readonly SelectionRow[]>(selection, bulkEdit.isPending);

  const held = useHeldBack();

  const open = () => {
    press(BULK_CATEGORY_FAILED_TEXT, (read, gone) => {
      if (allGone(read, gone) || held(read)) return;
      flow.open(planRows('category', read, accounts, categories), read, gone);
    });
  };
  const rows = flow.picked;
  // Read only while the dialog is asked for: this hook stays on the page, and a mounted read holds up saves.
  const { ready, help } = useCategoryHelp(useDeviceToday(), rows !== null);
  const waiting = rows !== null && !ready;
  // The press ends with its selection, for good: it never acts on what was let go.
  if (waiting && selection.keys.length === 0) flow.drop();

  const submit = (pick: CategoryPick) => {
    if (bulkEdit.isPending || rows === null || held(rows)) return;
    if (!isLivePick(categories, pick)) {
      flow.drop();
      toast.error(CATEGORY_GONE_TEXT);
      return;
    }
    const name = categories.find((c) => c.id === pick.categoryId)?.name ?? '';
    flow.finish(
      () =>
        bulkEdit.mutateAsync({
          rows,
          pick: {
            action: 'category',
            categoryId: pick.categoryId,
            subcategoryId: pick.subcategoryId,
            pickedKind: pick.kind,
          },
        }),
      {
        doneText: (count, skipped) => categoryChangedText(count, name, skipped),
        undo: (token) => undoEdit.mutateAsync(token),
        failedText: BULK_CATEGORY_FAILED_TEXT,
      },
    );
  };

  const plan = rows === null ? null : planRows('category', rows, accounts, categories);
  const dialog: BulkCategoryDialogData | null =
    rows === null || plan === null || !ready
      ? null
      : {
          eligible: plan.eligible.length,
          selected: selection.keys.length,
          initialKind: firstKind(plan.eligible, categories),
          categories,
          help,
          refundsFor: (kind) => planRows('category', rows, accounts, categories, kind).refunds,
          saving: bulkEdit.isPending,
          onChange: submit,
          onCancel: flow.cancel,
        };
  return { actions: { category: open }, saving: bulkEdit.isPending, waiting, dialog };
}
