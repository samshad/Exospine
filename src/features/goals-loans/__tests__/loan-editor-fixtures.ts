import {
  type CategoryId,
  type CivilDate,
  type Loan,
  type LoanId,
  type LoanSums,
  type MinorUnits,
} from '@/domain';

import type { LoanBuildContext } from '../model/loan-editor';
import { formFromLoan, type LoanForm } from '../model/loan-form';
import { BOOK, book, FORMATTING, usd } from './loan-fixtures';

export const START = '2027-03-10' as CivilDate;
const USD = FORMATTING.findCurrency(usd);
const ID = 'l1' as LoanId;

/** A Flexible Loan of 1,000.00 USD, lent from no account. */
const savedLoan = (over: Partial<Loan>): Loan => ({
  id: ID,
  name: 'Loan to Sam',
  direction: 'lent',
  principal: 100000 as MinorUnits,
  currency: usd,
  bookId: BOOK,
  startMode: 'none',
  accountId: null,
  planKind: 'flexible',
  installmentCount: null,
  intervalCount: null,
  intervalUnit: null,
  firstDueDate: null,
  monthlyPayment: null,
  monthlyPaymentIsManual: false,
  countedCategoryId: 'c1' as CategoryId,
  interestCategoryId: null,
  installmentPaymentAmount: null,
  source: null,
  product: null,
  note: null,
  targetDate: null,
  colour: null,
  icon: null,
  emoji: null,
  archivedInstallmentCount: null,
  isPinned: true,
  isArchived: false,
  sortOrder: 0,
  ...over,
});

/** The monthly plan fields of a Loan. */
export const monthlyPlan = (installmentCount: number, firstDueDate: string): Partial<Loan> => ({
  planKind: 'installments',
  installmentCount,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: firstDueDate as CivilDate,
});

/** What `buildLoan` is given for a new Loan. */
export const newLoanContext: LoanBuildContext = {
  stored: null,
  newId: ID,
  info: USD,
  marks: FORMATTING.marks,
  settings: FORMATTING.settings,
  accounts: [],
  books: [book()],
};

/** A saved Loan opened in the editor: its form and what `buildLoan` is given. */
export function openedLoan(
  over: Partial<Loan>,
  { more = 0, paid = 0 }: { readonly more?: number; readonly paid?: number } = {},
): { readonly form: LoanForm; readonly ctx: LoanBuildContext } {
  const stored = savedLoan(over);
  const paymentsMade = paid > 0 ? 1 : 0;
  const sums: LoanSums = {
    loan: stored,
    started: stored.principal + more,
    paid,
    forgiven: 0,
    paymentsMade,
    otherRows: paymentsMade + (more > 0 ? 1 : 0),
  };
  return {
    form: formFromLoan(stored, START, USD, FORMATTING.marks),
    ctx: { ...newLoanContext, stored, sums },
  };
}
