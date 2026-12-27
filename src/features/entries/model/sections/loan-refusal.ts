import {
  BEFORE_LOAN_START_TEXT,
  isLoanWriteRefusal,
  LOAN_SETTLED_TEXT,
  type LoanWriteRefusal,
} from '@/domain';
import {
  FUTURE_PAID_DATE_TEXT,
  lateChangeRefusalText,
  PAYMENT_NOT_RECORDED_TEXT,
} from '@/domain/loans/loan-pay-text';

import { GENERAL_PROBLEM_TEXT } from '../entry-messages';

/** What a Loan refusal says in the Entry editor where it has words of its own, else undefined. */
export function loanRefusalLine(reason: LoanWriteRefusal): string | undefined {
  switch (reason) {
    case 'settled':
      return LOAN_SETTLED_TEXT;
    case 'future-date':
      return FUTURE_PAID_DATE_TEXT;
    case 'before-start':
      return BEFORE_LOAN_START_TEXT;
    case 'not-recorded':
      return PAYMENT_NOT_RECORDED_TEXT;
    default:
      return undefined;
  }
}

/**
 * What a refused Loan write says, else null. A `LoanWriteRefused` is told by its `reason` (the
 * class stays in the lazy Loan code); a storage error also has a `reason` but carries a `kind`,
 * and a lost connection keeps retrying with the save banner, so neither is mapped here.
 */
export function loanWriteRefusalText(error: unknown): string | null {
  if (typeof error !== 'object' || error === null || 'kind' in error || !('reason' in error)) {
    return null;
  }
  const { reason } = error;
  if (!isLoanWriteRefusal(reason)) return null;
  if ('ofChange' in error && error.ofChange === true) return lateChangeRefusalText(reason);
  return loanRefusalLine(reason) ?? GENERAL_PROBLEM_TEXT;
}
