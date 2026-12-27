import {
  accountStatement,
  entrySeed,
  loanRow,
  loanStatement,
  testAccount,
  testEntry,
  testLoan,
  testTransfer,
} from '@/db/testing';
import {
  BALANCE_CORRECTION_TITLE,
  type AccountId,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type EntryId,
  type LoanId,
  type MinorUnits,
} from '@/domain';

import { waiting } from './overview-seed';
import { ONBOARDED } from './render-app';

const day = (value: string) => value as CivilDate;
const SAVINGS = 'acc-sav' as AccountId;
const USD_ACCOUNT = 'acc-usd' as AccountId;

/** One Entry titled by its id in December 2026 (Cash, CAD, outflow) unless overridden. */
export const dec = (id: string, date: string, over = {}) =>
  testEntry({ id: id as EntryId, title: id, occurredOn: day(date), ...over });

/** A December with every kind of line, a November Entry that must stay out, a waiting and a Skipped one. */
export const LEDGER_SEED = [
  ...ONBOARDED,
  accountStatement(testAccount({ id: SAVINGS, name: 'Savings' })),
  accountStatement(
    testAccount({ id: USD_ACCOUNT, name: 'Dollars', currency: 'USD' as CurrencyCode }),
  ),
  loanStatement(testLoan({ id: 'Sam' as LoanId, name: 'Sam' })),
  ...entrySeed([
    dec('Coffee', '2026-12-03'),
    dec('Pay', '2026-12-05', { direction: 'inflow', amount: 50000 as MinorUnits }),
    ...testTransfer('tg1', DEFAULT_ACCOUNT_ID, SAVINGS, {
      amount: 2000 as MinorUnits,
      occurredOn: day('2026-12-06'),
    }),
    dec('Fix', '2026-12-07', {
      kind: 'balance-correction',
      title: BALANCE_CORRECTION_TITLE,
      categoryId: null,
      direction: 'inflow',
      amount: 500 as MinorUnits,
    }),
    loanRow('PaidSam', 'Sam' as LoanId, 'loan-payment', 3000, {
      occurredOn: day('2026-12-08'),
      title: 'PaidSam',
    }),
    dec('Dollar', '2026-12-09', {
      accountId: USD_ACCOUNT,
      currency: 'USD' as CurrencyCode,
      amount: 700 as MinorUnits,
    }),
    dec('Old', '2026-11-20'),
    waiting('Waiting'),
    waiting('Skipped', { status: 'skipped' }),
  ]),
];
