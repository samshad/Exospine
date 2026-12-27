import type { LoanUndo, ResolutionUndo } from '@/domain';
import { isRetryingSave, UncheckedSaveError } from '@/shared/lib/retrying-save';

import { type BatchUndone, type UndoneCount, withLoanUndos } from '../model/batch-texts';

/** What a batch wrote, and the two writes that take it back. */
interface WrittenBatch {
  readonly loanUndos: readonly LoanUndo[];
  readonly undoLoan: (undo: LoanUndo) => Promise<{ readonly kind: 'done' | 'refused' }>;
  readonly undos: readonly ResolutionUndo[];
  readonly undoRows: (undos: readonly ResolutionUndo[]) => Promise<UndoneCount>;
}

/**
 * Takes a batch back in the opposite order of writing: the loan payments, last paid first, each its
 * own write, then the rest in one. Whatever becomes of one of them, the others are still tried.
 */
export async function undoBatch(batch: WrittenBatch): Promise<BatchUndone> {
  const loans = { undone: 0, refused: 0 };
  let rows: UndoneCount = { undone: 0, refused: [] };
  let kept = 0;
  let failed = 0;
  let unchecked = false;
  const missed = (error: unknown, count: number) => {
    if (isRetryingSave(error)) kept += count;
    else if (error instanceof UncheckedSaveError) unchecked = true;
    else failed += count;
  };
  for (const one of [...batch.loanUndos].reverse()) {
    try {
      const { kind } = await batch.undoLoan(one);
      if (kind === 'done') loans.undone += 1;
      else loans.refused += 1;
    } catch (error) {
      missed(error, 1);
    }
  }
  if (batch.undos.length > 0) {
    try {
      rows = await batch.undoRows(batch.undos);
    } catch (error) {
      missed(error, batch.undos.length);
    }
  }
  return { ...withLoanUndos(rows, loans), kept, failed, unchecked };
}
