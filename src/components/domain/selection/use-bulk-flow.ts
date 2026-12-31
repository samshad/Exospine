import { type BulkPlan, type BulkWriteSkip, nothingChangedText, type Rebooked } from '@/domain';
import { useWriteOnce } from '@/shared/hooks/use-write-once';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';
import { toast } from 'sonner';

import { announceBulk, type BulkOutcome, type BulkWritten } from './bulk-announce';
import { withGone } from './use-ticked-press';

export interface BulkTail<Token extends BulkWritten> {
  readonly doneText: (
    count: number,
    skipped: readonly BulkWriteSkip[],
    rebooked: Rebooked | null,
  ) => string;
  readonly undo: (token: Token) => Promise<{ left: number }>;
  readonly failedText: string;
}

export interface BulkFlow<Picked> {
  /** What the open dialog acts on; null while it is closed. */
  readonly picked: Picked | null;
  /** `gone`: the ticked Entries with no row left, told with the skips. */
  readonly open: (
    plan: Pick<BulkPlan, 'eligible' | 'skipped'>,
    picked: Picked,
    gone?: number,
  ) => void;
  readonly drop: () => void;
  readonly cancel: () => void;
  /** Starts `write`; does nothing while an earlier one is on its way. */
  readonly finish: <Token extends BulkWritten>(
    write: () => Promise<BulkOutcome<Token>>,
    tail: BulkTail<Token>,
  ) => void;
}

/**
 * The steps every bulk Entry-list Category, Account, Book and Copy action shares. `open` is the open guard:
 * nothing while a write runs, and a "Nothing changed." toast (the selection
 * stays, D20) when no row is eligible. `finish` closes the dialog, clears the selection only when
 * something changed (D12, D20), toasts with Undo, and toasts the failed text when the change was not kept.
 */
export function useBulkFlow<Picked>(
  selection: { readonly clear: () => void },
  pending: boolean,
): BulkFlow<Picked> {
  const [dialog, setDialog] = useState<{ picked: Picked; gone: number } | null>(null);
  const picked = dialog?.picked ?? null;
  const once = useWriteOnce();
  const drop = () => {
    setDialog(null);
  };
  return {
    picked,
    open: (plan, next, gone = 0) => {
      if (pending) return;
      if (plan.eligible.length === 0) {
        toast.warning(nothingChangedText(withGone(plan.skipped, gone)));
        return;
      }
      setDialog({ picked: next, gone });
    },
    drop,
    cancel: () => {
      if (!pending) drop();
    },
    finish: (write, tail) => {
      const gone = dialog?.gone ?? 0;
      once(write)
        ?.then((outcome) => {
          drop();
          // Remove from a Budget or Goal comes here with no dialog.
          if (picked !== null) guardSecondPress();
          if (outcome.done.entries > 0) selection.clear();
          announceBulk(
            { ...outcome, skipped: withGone(outcome.skipped, gone) },
            tail.doneText,
            tail.undo,
          );
        })
        .catch((error: unknown) => {
          toastIfNotKept(error, tail.failedText);
        });
    },
  };
}
