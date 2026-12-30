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

import type { DbClient, Statement } from '../client/db-client';
import { payLoan, readWaitingEntries } from '../repositories/loan-actions-repository';
import { readLoanRows } from '../repositories/loan-rows-read';
import {
  archiveLoanStatements,
  createLoanStatements,
} from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import { migrate } from '../schema/migrate';
import { testLoan } from '../testing/loan-fixture';
import { createMemoryClient } from '../testing/memory-client';
import { envAt } from './loan-action-setup';
import { realEdit, realRestore } from './loan-real-writes';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const date = (value: string) => value as CivilDate;
let counter = 0;
const nextId = () => `rs-${String((counter += 1))}` as EntryId;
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

async function open(paid: readonly string[]) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(
    createLoanStatements(testLoan(PLAN as Partial<Loan>), date('2026-12-01'), nextId, utcMillis(1)),
  );
  for (const paidOn of paid) {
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

async function current() {
  const found = await getLoan(client, LOAN);
  if (found === null) throw new Error('missing loan');
  return found;
}

/** Archive, then turn the plan back on from `firstOn`. */
async function archiveAndRestore(firstOn: string) {
  await archive();
  await client.transaction(await restoreFrom(firstOn));
}

async function archive() {
  const before = await current();
  const rows = await readLoanRows(client, LOAN);
  await client.transaction(archiveLoanStatements(before.loan, rows.waiting, 'g1', utcMillis(2)));
}

const restoreFrom = (firstOn: string) =>
  realRestore(
    client,
    LOAN,
    { firstOn: date(firstOn), withPlan: true },
    { groupId: 'g2', nextId, now: utcMillis(3), stamp: 'now' },
  );

const editOf = (change: Partial<Loan>, groupId = 'g') =>
  realEdit(
    client,
    LOAN,
    change,
    { groupId, nextId, now: utcMillis(9), stamp: 'now' },
    date('2026-12-01'),
  );

async function save(change: Partial<Loan>) {
  await client.transaction(await editOf(change));
}

/** Every row that a write of a Loan can touch. */
const everyRow = async () => ({
  loans: await client.query('SELECT * FROM loans ORDER BY id'),
  entries: await client.query('SELECT * FROM entries ORDER BY id'),
  markers: await client.query('SELECT * FROM delete_markers ORDER BY id'),
});

/** Another write renames the Loan, which moves its stamp; then `statements` run. */
async function runAfterAnotherWrite(statements: Statement[]) {
  expect(statements).not.toHaveLength(0);
  await client.transaction(await editOf({ name: 'Elsewhere' }, 'other'));
  const after = await everyRow();
  expect(after.loans).toMatchObject([{ name: 'Elsewhere' }]);
  await client.transaction(statements);
  expect(await everyRow()).toEqual(after);
}

const waiting = async () => (await readLoanRows(client, LOAN)).waiting;

describe('editing a Loan after Turn plan back on', () => {
  it('keeps the payments at 100 when 3 of 12 were paid, archived, restored, then the interval changes', async () => {
    await open(['2027-01-10', '2027-02-10', '2027-03-10']);
    await archiveAndRestore('2027-04-10');
    expect((await current()).loan.installmentCount).toBe(12);
    await save({ intervalCount: 2 });
    const rows = await waiting();
    expect(rows).toHaveLength(9);
    expect(rows[1]?.dueOn).toBe('2027-06-10');
    expect(rows.every((row) => row.amount === 10000)).toBe(true);
  });

  it('moves the first due date when nothing was paid, so a later edit lands no Installment in the past', async () => {
    await open([]);
    await archiveAndRestore('2027-06-20');
    expect((await current()).loan.firstDueDate).toBe('2027-06-20');
    await save({ principal: 130000 as never });
    const rows = await waiting();
    expect(rows).toHaveLength(12);
    expect(rows.reduce((sum, row) => sum + row.amount, 0)).toBe(130000);
    expect(rows.every((row) => row.dueOn >= '2027-06-20')).toBe(true);
  });
});

describe('a write of a Loan that changed since it was read', () => {
  it('an edit writes nothing', async () => {
    await open([]);
    await runAfterAnotherWrite(await editOf({ intervalCount: 2 }));
  });

  it('a Restore writes nothing', async () => {
    await open([]);
    await archive();
    await runAfterAnotherWrite(await restoreFrom('2027-04-10'));
  });
});
