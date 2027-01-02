/** The texts of the loan note in the Entry form, written out from R34, and a person with a Car loan. */
import type { Statement } from '@/db';
import { entrySeed, loanRow, loanStatement, testLoan } from '@/db/testing';
import type { CategoryId, CurrencyCode, LoanId } from '@/domain';

import { FULL_PERSON } from './category-picker';

export const NOTE_CHOOSE = 'Is this a payment on a loan? Link it, so that it is not entered twice.';
export const CHOOSE_BUTTON = 'Choose the loan';
export const NOTE_SCHEDULED =
  "If this pays one of your loans, add it on the loan's page instead, so that it is not entered twice.";

export const LOAN_ID = 'l-car' as LoanId;
export const CAR_LOAN = testLoan({
  id: LOAN_ID,
  name: 'Car loan',
  direction: 'borrowed',
  currency: 'CAD' as CurrencyCode,
  countedCategoryId: 'cat-car' as CategoryId,
});
export const PRINCIPAL = loanRow('p1', LOAN_ID, 'loan-principal', 100000);
export const person = (...more: readonly Statement[][]): Statement[] => [
  ...FULL_PERSON,
  ...more.flat(),
];
export const loanSeed = (
  loan: typeof CAR_LOAN = CAR_LOAN,
  rows: readonly ReturnType<typeof loanRow>[] = [PRINCIPAL],
): Statement[] => [loanStatement(loan), ...entrySeed(rows)];

/** A person with the full list and one open Car loan they pay back in CAD. */
export const WITH_LOAN = person(loanSeed());
