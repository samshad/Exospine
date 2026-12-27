import type { BulkWriteSkip, Entry, Selection } from '@/domain';

import { heldBack } from '../held-entries';
import type { BulkWritten } from './bulk-announce';
import { useBulkFlow } from './use-bulk-flow';

export interface BulkRemoveConfig<Row, Token extends BulkWritten> {
  readonly selection: Selection;
  /** The selected rows as read now. */
  readonly live: readonly Row[];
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
 * as read now, then toasts with Undo through the shared bulk flow; a refused write keeps the selection.
 */
export function useBulkRemove<Row extends { readonly entry: Entry }, Token extends BulkWritten>(
  config: BulkRemoveConfig<Row, Token>,
): () => void {
  const { selection, live, pending, save, write, undo, doneText, failedText } = config;
  const flow = useBulkFlow<never>(selection, live, pending);
  return () => {
    if (pending || live.length === 0) return;
    const ticked = live.map((row) => row.entry);
    if (heldBack(ticked, save)) return;
    flow.finish(
      () =>
        write(live).then(({ token, removed, skipped }) => ({
          token,
          done: { entries: removed },
          skipped,
        })),
      { doneText, undo, failedText },
    );
  };
}
