// @vitest-environment node
import {
  type CategoryId,
  type CivilDate,
  type EntryId,
  type Loan,
  type LoanId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { createEntryStatement } from '../repositories/entries-repository';
import { readLoanRows } from '../repositories/loan-rows-read';
import { createLoanStatements, saveLoanStatements } from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import { migrate } from '../schema/migrate';
import { loanRow, testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { openInterestLoan } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const date = (value: string) => value as CivilDate;
const category = (id: string) => id as CategoryId;
let counter = 0;
const nextId = () => `n${String((counter += 1))}` as EntryId;
const PLAN = {
  planKind: 'installments',
  installmentCount: 4,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2027-01-10'),
  countedCategoryId: category('old'),
} as const;

interface Row extends Record<string, string | number | null> {
  kind: string;
  status: string;
  amount: number;
  occurred_on: string;
  category_id: string | null;
}
const loanRows = () =>
  client.query<Row>(
    `SELECT kind, status, amount, occurred_on, category_id FROM entries
     WHERE loan_id = 'loan-1' ORDER BY occurred_on, id`,
  );

async function open(loan: Loan) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction([
    ...createLoanStatements(loan, date('2026-12-01'), nextId, utcMillis(1)),
    createEntryStatement(
      loanRow('paid', loan.id, 'loan-payment', 10000, {
        direction: 'inflow',
        accountId: null,
        categoryId: category('old'),
        occurredOn: date('2026-12-20'),
      }),
    ),
  ]);
}

async function save(change: Partial<Loan>, startOn = '2026-12-01') {
  const current = await getLoan(client, 'loan-1' as LoanId);
  if (current === null) throw new Error('missing loan');
  const rows = await readLoanRows(client, current.loan.id);
  await client.transaction(
    saveLoanStatements(
      { current, loan: { ...current.loan, ...change }, startOn: date(startOn), rows },
      'g',
      nextId,
      utcMillis(9),
    ),
  );
}

describe('saving a Loan rewrites its rows', () => {
  it('moves every No-account payment, waiting Installments included, to the new counted Category', async () => {
    await open(testLoan(PLAN));
    await save({ countedCategoryId: category('new') });
    const payments = (await loanRows()).filter((row) => row.kind === 'loan-payment');
    expect(payments).toHaveLength(5);
    expect(payments.map((row) => row.category_id)).toEqual(Array<string>(5).fill('new'));
    expect((await loanRows()).find((row) => row.kind === 'loan-principal')?.category_id).toBeNull();
  });

  it('moves a payment made from an Account to the new counted Category too', async () => {
    await open(testLoan(PLAN));
    await client.transaction([
      accountStatement(testAccount()),
      createEntryStatement(
        loanRow('from-checking', 'loan-1' as LoanId, 'loan-payment', 5000, {
          direction: 'inflow',
          accountId: testAccount().id,
          categoryId: category('old'),
          occurredOn: date('2026-12-21'),
        }),
      ),
    ]);
    await save({ countedCategoryId: category('new') });
    const fromChecking = (await loanRows()).find((row) => row.occurred_on === '2026-12-21');
    expect(fromChecking?.category_id).toBe('new');
  });

  it('leaves the Category alone when it did not change', async () => {
    await open(testLoan(PLAN));
    await save({ name: 'Renamed' });
    const payments = (await loanRows()).filter((row) => row.kind === 'loan-payment');
    expect(payments.every((row) => row.category_id === 'old')).toBe(true);
    const titles = await client.query<{ title: string }>(
      `SELECT title FROM entries WHERE loan_id = 'loan-1' AND status = 'scheduled'`,
    );
    expect(titles.every((row) => row.title === 'Renamed')).toBe(true);
  });

  it('rewrites the first Principal row amount and date and respreads the Installments over what is left', async () => {
    await open(testLoan(PLAN));
    await save({ principal: 150000 as never }, '2026-11-20');
    const found = await loanRows();
    expect(found.find((row) => row.kind === 'loan-principal')).toMatchObject({
      amount: 150000,
      occurred_on: '2026-11-20',
    });
    const waiting = found.filter((row) => row.status === 'scheduled');
    expect(waiting.reduce((sum, row) => sum + row.amount, 0)).toBe(140000);
    // One of the 4 payments is made (a plain payment); the 4 that wait are not dropped to 3.
    expect(waiting).toHaveLength(4);
    expect(waiting.map((row) => row.amount)).toEqual([35000, 35000, 35000, 35000]);
  });

  it('keeps a lend more row in Started when the first Principal amount changes', async () => {
    await open(testLoan(PLAN));
    await client.transaction([
      createEntryStatement(
        loanRow('more', 'loan-1' as LoanId, 'loan-principal', 20000, {
          direction: 'outflow',
          accountId: null,
          occurredOn: date('2026-12-15'),
        }),
      ),
    ]);
    await save({ principal: 150000 as never });
    const found = await loanRows();
    const waiting = found.filter((row) => row.status === 'scheduled');
    expect(waiting.reduce((sum, row) => sum + row.amount, 0)).toBe(160000);
    expect(found.find((row) => row.occurred_on === '2026-12-15')?.amount).toBe(20000);
  });

  it('removes the waiting Installments when a plan turns Flexible', async () => {
    await open(testLoan(PLAN));
    await save({ planKind: 'flexible', installmentCount: null, firstDueDate: null });
    expect((await loanRows()).filter((row) => row.status === 'scheduled')).toHaveLength(0);
  });
});

const payments = () =>
  client.query(
    `SELECT status, loan_interest_amount IS NULL AS none, category_id AS category, COUNT(*) AS n
     FROM entries WHERE kind = 'loan-payment' GROUP BY 1, 2, 3 ORDER BY 1, 2`,
  );

describe('saving a Loan with interest', () => {
  it('moves every payment with interest to the new interest Category, and no other', async () => {
    client = await openInterestLoan();
    await client.transaction([
      {
        sql: `UPDATE entries SET status = 'posted'
          WHERE status = 'scheduled' AND occurred_on IN ('2027-01-10', '2027-02-10')`,
      },
      {
        sql: `UPDATE entries SET loan_interest_amount = NULL, category_id = NULL
          WHERE occurred_on IN ('2027-02-10', '2027-03-10')`,
      },
    ]);
    await save({ interestCategoryId: category('fees') });
    expect(await payments()).toEqual([
      { status: 'posted', none: 0, category: 'fees', n: 1 },
      { status: 'posted', none: 1, category: null, n: 1 },
      { status: 'scheduled', none: 0, category: 'fees', n: 9 },
      { status: 'scheduled', none: 1, category: null, n: 1 },
    ]);
  });

  it('a new counted Category never touches a payment with interest', async () => {
    await open(testLoan(PLAN));
    await client.transaction([
      {
        sql: `UPDATE entries SET loan_interest_amount = 100, category_id = 'bank'
          WHERE id = 'paid'`,
      },
    ]);
    await save({ countedCategoryId: category('new') });
    expect(await payments()).toEqual([
      { status: 'posted', none: 0, category: 'bank', n: 1 },
      { status: 'scheduled', none: 1, category: 'new', n: 4 },
    ]);
  });
});
