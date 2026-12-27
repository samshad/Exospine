import { LOAN_UNDO_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { describe, expect, it } from 'vitest';

import { loanUndoOutcomeText } from '../model/loan-undo-text';

describe('loanUndoOutcomeText', () => {
  it('says nothing after a done Undo and the refusal words otherwise', () => {
    expect(loanUndoOutcomeText({ kind: 'done' })).toBeNull();
    expect(loanUndoOutcomeText({ kind: 'refused', reason: 'already-undone' })).toBe(
      "Couldn't undo. It was already undone.",
    );
    expect(loanUndoOutcomeText({ kind: 'refused', reason: 'changed' })).toBe(
      "Couldn't undo. A row changed since.",
    );
  });

  it('has one text for an Undo whose write failed', () => {
    expect(LOAN_UNDO_FAILED_TEXT).toBe("Couldn't undo. Nothing was changed.");
  });
});
