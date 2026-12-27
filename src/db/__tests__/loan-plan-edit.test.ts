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
import { payLoan, readWaitingEntries } from '../repositories/loan-actions-repository';
import { readLoanRows } from '../repositories/loan-rows-read';
import { createLoanStatements, saveLoanStatements } from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import { migrate } from '../schema/migrate';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { envAt } from './loan-action-setup';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const date = (value: string) => value as CivilDate;
let counter = 0;
const nextId = () => `plan-${String((counter += 1))}` as EntryId;
const LOAN = 'loan-1' as LoanId;
const PLAN = {
  principal: 120000,
  planKind: 'installments',
  installmentCount: 12,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2027-01-10'),
  countedCategoryId: 'old' as CategoryId,
} as const;

/** $1,200 over 12 monthly Installments from 2027-01-10, the first three paid through Pay. */
async function openWithThreePaid() {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(
    createLoanStatements(testLoan(PLAN as Partial<Loan>), date('2026-12-01'), nextId, utcMillis(1)),
  );
  for (const paidOn of ['2027-01-10', '2027-02-10', '2027-03-10']) {
    const [soonest] = await readWaitingEntries(client, LOAN);
    const outcome = await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: 10000,
        date: date(paidOn),
        today: date('2027-03-31'),
        accountId: null,
        paying: soonest?.id ?? null,
      },
      envAt(100),
    );
    if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
    await client.transaction(outcome.value.statements);
  }
}

async function save(change: Partial<Loan>) {
  const current = await getLoan(client, LOAN);
  if (current === null) throw new Error('missing loan');
  const rows = await readLoanRows(client, LOAN);
  await client.transaction(
    saveLoanStatements(
      { current, loan: { ...current.loan, ...change }, startOn: date('2026-12-01'), rows },
      'g',
      nextId,
      utcMillis(9),
    ),
  );
}

const waiting = async () => (await readLoanRows(client, LOAN)).waiting;
const APRIL_TO_DECEMBER = Array.from(
  { length: 9 },
  (_, i) => `2027-${String(i + 4).padStart(2, '0')}-10`,
);

describe('saving a Loan with Installments already paid (03:807, 02 §4.8.4)', () => {
  it('respreads what is left over the Installments that still wait, from the soonest', async () => {
    await openWithThreePaid();
    await save({ principal: 130000 as never });
    const rows = await waiting();
    // $1,300 less $300 paid: $1,000.00 over 9, the last taking the rounding.
    expect(rows).toHaveLength(9);
    expect(rows.map((row) => row.dueOn)).toEqual(APRIL_TO_DECEMBER);
    expect(rows.map((row) => row.amount)).toEqual([...Array<number>(8).fill(11111), 11112]);
    expect((await getLoan(client, LOAN))?.remaining).toBe(100000);
  });

  it('an interval-only change keeps the count and starts at the soonest waiting date', async () => {
    await openWithThreePaid();
    await save({ intervalCount: 2 });
    const rows = await waiting();
    expect(rows).toHaveLength(9);
    expect(rows.map((row) => row.dueOn).slice(0, 3)).toEqual([
      '2027-04-10',
      '2027-06-10',
      '2027-08-10',
    ]);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(90000);
  });

  it('a new count means total payments: 12 to 6 with 3 paid leaves 3 waiting from the soonest', async () => {
    await openWithThreePaid();
    await save({ installmentCount: 6 });
    const rows = await waiting();
    expect(rows.map((row) => row.dueOn)).toEqual(['2027-04-10', '2027-05-10', '2027-06-10']);
    expect(rows.map((row) => row.amount)).toEqual([30000, 30000, 30000]);
  });

  it('Installments deleted unpaid come back as waiting on save, from the soonest waiting', async () => {
    await openWithThreePaid();
    const [first, second] = await readWaitingEntries(client, LOAN);
    await client.transaction([
      {
        sql: 'DELETE FROM entries WHERE id IN (?, ?)',
        params: [first?.id ?? '', second?.id ?? ''],
      },
    ]);
    expect(await waiting()).toHaveLength(7);
    await save({ principal: 130000 as never });
    const rows = await waiting();
    // April and May were deleted unpaid: 12 - 3 made = 9, from June 10 on, none back-dated.
    expect(rows.map((row) => row.dueOn)).toEqual([
      ...APRIL_TO_DECEMBER.slice(2),
      '2028-01-10',
      '2028-02-10',
    ]);
  });

  it('a payment from Record payment counts as one made', async () => {
    await openWithThreePaid();
    // The dialog names the soonest Installment, April's.
    const [april] = await waiting();
    const outcome = await payLoan(
      client,
      {
        loanId: LOAN,
        seen: null,
        amount: 10000,
        date: date('2027-03-20'),
        today: date('2027-03-31'),
        accountId: null,
        paying: april?.id ?? null,
      },
      envAt(100),
    );
    if (!outcome.ok) throw new Error(`refused: ${outcome.error}`);
    await client.transaction(outcome.value.statements);
    expect((await getLoan(client, LOAN))?.paymentsMade).toBe(4);
    await save({ principal: 130000 as never });
    // $1,300 less $400 paid: $900 over 12 - 4 = 8, from May 10 (April's is paid).
    const rows = await waiting();
    expect(rows).toHaveLength(8);
    expect(rows.at(0)?.dueOn).toBe('2027-05-10');
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(90000);
  });

  it('a count not above the payments made schedules no Installment and leaves Remaining', async () => {
    await openWithThreePaid();
    await save({ installmentCount: 3, principal: 150000 as never });
    expect(await waiting()).toHaveLength(0);
    expect((await getLoan(client, LOAN))?.remaining).toBe(120000);
  });

  it('refuses a moved first due date once payments are made, and writes nothing', async () => {
    await openWithThreePaid();
    await expect(save({ firstDueDate: date('2027-01-20') })).rejects.toThrow(
      'The first due date is fixed once a loan has payments.',
    );
    expect((await getLoan(client, LOAN))?.loan.firstDueDate).toBe('2027-01-10');
    await save({ firstDueDate: date('2027-01-10'), name: 'Renamed' });
    expect((await getLoan(client, LOAN))?.loan.name).toBe('Renamed');
  });
});
