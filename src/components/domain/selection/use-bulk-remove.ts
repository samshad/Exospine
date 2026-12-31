import type { BulkWriteSkip, Entry, Selection } from '@/domain';

import { heldBack } from '../held-entries';
import type { BulkWritten } from './bulk-announce';
import { useBulkFlow } from './use-bulk-flow';
import { allGone, type TickedPress, withGone } from './use-ticked-press';

export interface BulkRemoveConfig<Row, Token extends BulkWritten> {
  readonly selection: Selection;
  /** The bar's `useTickedPress`. */
  readonly press: TickedPress<Row>;
  readonly pending: boolean;
  /** `useSaveState`: what the press says while a ticked Entry is held. */
  readonly save: Parameters<typeof heldBack>[1];
  /** The write for those rows; its token goes to `undo`. */
  readonly write: (
    rows: readonly Row[],
  ) => Promise<{ token: Token | null; removed: number; skipped: readonly BulkWriteSkip[] }>;
  readonly undo: (token: Token) => Promise<{ left: number }>;
  readonly doneText: (count: number, skipped: readonly BulkWriteSkip[]) => string;
  readonly failedText: string;
}

/**
 * "Remove from this Budget or Goal" in the Selection bar: the returned `run` writes the selected rows
 * as read for the press, then toasts with Undo through the shared bulk flow; a refused write keeps the selection.
 */
export function useBulkRemove<Row extends { readonly entry: Entry }, Token extends BulkWritten>(
  config: BulkRemoveConfig<Row, Token>,
): () => void {
  const { selection, press, pending, save, write, undo, doneText, failedText } = config;
  const flow = useBulkFlow<never>(selection, pending);
  return () => {
    if (pending) return;
    press(failedText, (rows, gone) => {
      if (allGone(rows, gone)) return;
      const ticked = rows.map((row) => row.entry);
      if (heldBack(ticked, save)) return;
      flow.finish(
        () =>
          write(rows).then(({ token, removed, skipped }) => ({
            token,
            done: { entries: removed },
            skipped: withGone(skipped, gone),
          })),
        { doneText, undo, failedText },
      );
    });
  };
}
