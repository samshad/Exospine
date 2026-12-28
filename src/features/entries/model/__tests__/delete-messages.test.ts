import type { LoanRestoreReason } from '@/domain';
import { describe, expect, it } from 'vitest';

import { loanUndoRefusedText } from '../delete-messages';

const MISFIT = 'This entry no longer fits its loan, so it cannot be restored.';

const OTHER_PLAN =
  'This loan has another payment plan now, and both together are more than is left on the loan.';

/** Every reason a Loan row can have, so a new one does not compile until its words are here. */
const SENTENCES: Record<Exclude<LoanRestoreReason, 'other-plan'>, string> = {
  archived: 'This loan is archived. Restore the loan first, then restore this entry.',
  settled: 'This loan is already settled, so this entry cannot be restored.',
  'above-limit': 'Restoring this would pay more than is left on the loan.',
  gone: 'The loan was deleted for good, so this entry cannot be restored.',
  'before-start': 'This entry is dated before the loan starts, so it cannot be restored.',
  'amount-invalid': MISFIT,
  'below-limit': MISFIT,
  locked: MISFIT,
  'kind-changed': MISFIT,
  'needs-loan':
    "This entry can't be kept without its loan. Restore the loan first, or delete this entry.",
  'other-plan-both':
    "This entry and the loan's own installments together are more than is left on the loan. Restore the loan on its own.",
  'interest-no-account':
    'This entry has interest in it, but the loan no longer goes through an account. It can come back once the loan does again.',
  'tax-not-counted':
    'If this entry came back, the tax on this loan would no longer count. Remove the tax or change the start date in the loan first, then restore this entry.',
};
const cases = Object.entries(SENTENCES) as [LoanRestoreReason, string][];

describe('loanUndoRefusedText', () => {
  it.each(cases)('says why one entry stays in Recently Deleted: %s', (reason, sentence) => {
    expect(loanUndoRefusedText(reason, 1)).toBe(`${sentence} It is still in Recently Deleted.`);
  });

  it.each(cases)('says why several entries stay in Recently Deleted: %s', (reason, sentence) => {
    expect(loanUndoRefusedText(reason, 3)).toBe(
      `${sentence} The entries are still in Recently Deleted.`,
    );
  });

  it('says how one entry comes back beside another payment plan', () => {
    expect(loanUndoRefusedText('other-plan', 1)).toBe(
      `${OTHER_PLAN} To bring this entry back, delete the installments that are waiting now, then restore it. It is still in Recently Deleted.`,
    );
  });

  it('says how several entries come back beside another payment plan', () => {
    expect(loanUndoRefusedText('other-plan', 3)).toBe(
      `${OTHER_PLAN} To bring these entries back, delete the installments that are waiting now, then restore them. The entries are still in Recently Deleted.`,
    );
  });

  it('sends the person to Recently Deleted when the Loan is there too', () => {
    expect(loanUndoRefusedText('loan-in-recently-deleted', 1)).toBe(
      'The loan is in Recently Deleted too. Restore both there.',
    );
  });

  it('names the Loan and the entries when several were deleted with it', () => {
    expect(loanUndoRefusedText('loan-in-recently-deleted', 3)).toBe(
      'The loan is in Recently Deleted too. Restore the loan and the entries there.',
    );
  });
});
