import { LoanRowUndoError } from '@/db';
import { describe, expect, it } from 'vitest';

import { undoFailedMessage } from '../undo-failed-message';

describe('undoFailedMessage', () => {
  it('gives the reason of a refused Loan row, for one entry', () => {
    expect(undoFailedMessage(new LoanRowUndoError('settled', 1))).toBe(
      'This loan is already settled, so this entry cannot be restored. It is still in Recently Deleted.',
    );
  });

  it('gives the reason of a refused Loan row, for several entries', () => {
    expect(undoFailedMessage(new LoanRowUndoError('above-limit', 3))).toBe(
      'Restoring this would pay more than is left on the loan. The entries are still in Recently Deleted.',
    );
  });

  it('says that the Loan is in Recently Deleted too', () => {
    expect(undoFailedMessage(new LoanRowUndoError('loan-in-recently-deleted', 1))).toBe(
      'The loan is in Recently Deleted too. Restore both there.',
    );
  });

  it('only says that the Undo failed for any other error', () => {
    expect(undoFailedMessage(new Error('disk full'))).toBe(
      "Couldn't undo. The entries are in Recently Deleted.",
    );
  });
});
