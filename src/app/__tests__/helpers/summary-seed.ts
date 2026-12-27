import {
  accountStatement,
  entrySeed,
  loanRow,
  loanStatement,
  testAccount,
  testLoan,
} from '@/db/testing';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type LoanId,
  type MinorUnits,
} from '@/domain';

import { dec } from './ledger-seed';
import { ONBOARDED } from './render-app';
import { waiting } from './overview-seed';

export const DOLLARS = 'acc-usd' as AccountId;
export const SAVINGS = 'acc-sav' as AccountId;

/**
 * Today is 15 Dec 2026. December holds a CAD expense ($12.00, Cash) and income ($500.00), a USD
 * expense ($7.00, Dollars), an overdue and a due-later bill, a closed Savings Account with one
 * Entry, and a $1,000.00 Loan to Sam with $30.00 paid back.
 */
export const SUMMARY_SEED = [
  ...ONBOARDED,
  accountStatement(
    testAccount({ id: DOLLARS, name: 'Dollars', currency: 'USD' as CurrencyCode, sortOrder: 1 }),
  ),
  accountStatement(testAccount({ id: SAVINGS, name: 'Savings', isClosed: true, sortOrder: 2 })),
  loanStatement(testLoan({ id: 'Sam' as LoanId, name: 'Sam' })),
  ...entrySeed([
    dec('Coffee', '2026-12-03'),
    dec('Pay', '2026-12-05', {
      direction: 'inflow',
      categoryId: 'cat-salary' as CategoryId,
      amount: 50000 as MinorUnits,
    }),
    dec('Dollar', '2026-12-09', {
      accountId: DOLLARS,
      currency: 'USD' as CurrencyCode,
      amount: 700 as MinorUnits,
    }),
    dec('Saved', '2026-12-11', { accountId: SAVINGS, amount: 300 as MinorUnits }),
    waiting('Late'),
    waiting('Soon', { occurredOn: '2026-12-20', dueOn: '2026-12-20', amount: 3000 as MinorUnits }),
    loanRow('Lend', 'Sam' as LoanId, 'loan-principal', 100000),
    loanRow('PaidSam', 'Sam' as LoanId, 'loan-payment', 3000, {
      occurredOn: '2026-12-08' as CivilDate,
    }),
  ]),
];
