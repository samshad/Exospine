import type { LoanMismatch, LoanRestoreReason, LoanRestoreStop } from './restore-loan';

const LOAN_MISFIT = 'This entry no longer fits its loan, so it cannot be restored.';

// Non-spec bodies (plan §10 item 11): why a Loan row cannot come back.
const LOAN_REFUSED_BODIES: Partial<Record<LoanRestoreReason, string>> = {
  archived: 'This loan is archived. Restore the loan first, then restore this entry.',
  settled: 'This loan is already settled, so this entry cannot be restored.',
  'above-limit': 'Restoring this would pay more than is left on the loan.',
  gone: 'The loan was deleted for good, so this entry cannot be restored.',
  'before-start': 'This entry is dated before the loan starts, so it cannot be restored.',
  'amount-invalid': LOAN_MISFIT,
  'needs-loan':
    "This entry can't be kept without its loan. Restore the loan first, or delete this entry.",
  'interest-no-account':
    'This entry has interest in it, but the loan no longer goes through an account. It can come back once the loan does again.',
  'other-plan-both':
    "This entry and the loan's own installments together are more than is left on the loan. Restore the loan on its own.",
  'tax-not-counted':
    'If this entry came back, the tax on this loan would no longer count. Remove the tax or change the start date in the loan first, then restore this entry.',
};

/** The Loan was changed since: what it is now, what the entry is, and when it can come back. */
function mismatchText(mismatch: LoanMismatch, entries: number): string {
  const entry = entries === 1 ? 'this entry' : 'one of these entries';
  if (mismatch.kind === 'other-currency') {
    const { loanCurrency, entryCurrency } = mismatch;
    return `This loan is now in ${loanCurrency}, but ${entry} is in ${entryCurrency}. It can come back once the loan is in ${entryCurrency} again.`;
  }
  const now = mismatch.loanDirection;
  const before = now === 'lent' ? 'borrowed' : 'lent';
  if (mismatch.kind === 'other-currency-and-side') {
    const { loanCurrency, entryCurrency } = mismatch;
    return `This loan is now ${now} in ${loanCurrency}, but ${entry} is from when it was ${before} in ${entryCurrency}. It can come back once the loan is ${before} in ${entryCurrency} again.`;
  }
  return `This loan is now ${now}, but ${entry} is from when it was ${before}. It can come back once the loan is ${before} again.`;
}

/** Beside another payment plan the Loan would wait for too much; the last sentence is the way out. */
const otherPlanText = (entries: number): string => {
  const [these, them] = entries === 1 ? ['this entry', 'it'] : ['these entries', 'them'];
  return `This loan has another payment plan now, and both together are more than is left on the loan. To bring ${these} back, delete the installments that are waiting now, then restore ${them}.`;
};

/**
 * Why a Loan row cannot come back: the same words in Recently Deleted and after an Undo.
 * `entries` is how many the person tried to bring back at once.
 */
export function loanRefusedText(reason: LoanRestoreStop, entries = 1): string {
  if (typeof reason !== 'string') return mismatchText(reason, entries);
  if (reason === 'other-plan') return otherPlanText(entries);
  return LOAN_REFUSED_BODIES[reason] ?? LOAN_MISFIT;
}
