import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  type Loan,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';

import type { DbClient } from '../client/db-client';
import type { LoanActionEnv } from '../repositories/loan-actions-repository';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { migrate } from '../schema/migrate';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';

export const LOAN = 'loan-1' as LoanId;
export const TODAY = '2026-12-19' as CivilDate;
export const date = (value: string) => value as CivilDate;

/** An Installments Loan of 1000.00: four monthly Installments of 250.00 from 10 Jan 2027, counted Category "old". */
export const INSTALLMENTS: Partial<Loan> = {
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2027-01-10'),
  countedCategoryId: 'old' as CategoryId,
};

let counter = 0;
const nextId = () => `n${String((counter += 1))}` as EntryId;

/** The environment of an action written at `at`. */
export const envAt = (
  at: number,
  group = 'g',
  stamp: LoanActionEnv['stamp'] = 'now',
): LoanActionEnv => ({
  nextId,
  groupId: group,
  now: utcMillis(at),
  stamp,
});

/** A fresh in-memory database holding the Loan, its Principal row and its waiting Installments, written at time 1. */
export async function openLoan(overrides: Partial<Loan> = INSTALLMENTS): Promise<DbClient> {
  const client = await createMemoryClient();
  await migrate(client);
  await client.transaction(
    createLoanStatements(testLoan(overrides), date('2026-12-01'), nextId, utcMillis(1)),
  );
  return client;
}

export interface StoredRow extends Record<string, string | number | null> {
  id: string;
  kind: string;
  status: string;
  amount: number;
  occurred_on: string;
  category_id: string | null;
  title: string;
}

/** The Loan's rows, oldest first. */
export const loanRows = (client: DbClient) =>
  client.query<StoredRow>(
    `SELECT id, kind, status, amount, occurred_on, category_id, title FROM entries
     WHERE loan_id = 'loan-1' ORDER BY occurred_on, id`,
  );

export const waitingAmounts = async (client: DbClient) =>
  (await loanRows(client)).filter((row) => row.status === 'scheduled').map((row) => row.amount);

export const ACCOUNT = 'acc-1' as AccountId;
export const BANK = 'bank' as CategoryId;

/** 10,000.00 over 12 months at 880.00, from an Account: 833.33 of the Loan in each, the rest interest. */
export const AT_880: Partial<Loan> = {
  startMode: 'account',
  accountId: ACCOUNT,
  principal: 1_000_000 as MinorUnits,
  planKind: 'installments',
  installmentCount: 12,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2027-01-10'),
  installmentPaymentAmount: 88000 as MinorUnits,
  interestCategoryId: BANK,
};

/** The Account of `AT_880` and two Categories, "bank" and "fees". */
export const interestSeed = () => [
  accountStatement(testAccount({ id: ACCOUNT })),
  ...categorySeed([
    testCategory({ id: BANK, name: 'Bank costs' }),
    testCategory({ id: 'fees' as CategoryId, name: 'Fees' }),
  ]),
];

/** `openLoan` with `interestSeed`. */
export async function openInterestLoan(overrides: Partial<Loan> = AT_880): Promise<DbClient> {
  const client = await openLoan(overrides);
  await client.transaction(interestSeed());
  return client;
}

/** The last waiting Installment, with its interest and Category. */
export const lastWaiting = async (client: DbClient) =>
  (
    await client.query<{ amount: number; interest: number | null; category: string | null }>(
      `SELECT amount, loan_interest_amount AS interest, category_id AS category FROM entries
       WHERE loan_id = 'loan-1' AND status = 'scheduled' ORDER BY occurred_on DESC LIMIT 1`,
    )
  )[0];
