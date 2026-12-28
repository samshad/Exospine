// @vitest-environment node
import {
  type CivilDate,
  type Loan,
  type Entry,
  type LoanId,
  type MinorUnits,
  TOO_LARGE,
} from '@/domain';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { DbClient } from '../client/db-client';
import {
  getLoan,
  listArchivedLoans,
  listLoans,
  listLoanTotals,
} from '../repositories/loans-repository';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { BIZ, made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const ALL = { kind: 'all' } as const;
const loanId = (id: string) => id as LoanId;
const amount = (n: number) => n as MinorUnits;
const row = (key: string, kind: Entry['kind'], value: number, over: Partial<Entry> = {}) =>
  made(key, '2026-12-05', {
    kind,
    loanId: 'l1',
    amount: amount(value),
    categoryId: null,
    direction: kind === 'loan-principal' ? 'outflow' : 'inflow',
    ...over,
  });
const installment = (key: string, due: string) =>
  row(key, 'loan-payment', 25000, {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    dueOn: due as CivilDate,
    occurredOn: due as CivilDate,
  });

async function open(entries: Entry[], ...loans: ReturnType<typeof testLoan>[]) {
  client = await openLedger(entries);
  await client.transaction(loans.map(loanStatement));
}
const L1 = testLoan({ id: loanId('l1'), principal: amount(100000) });

describe('Loan reads', () => {
  it('returns Started, Paid, Forgiven, Remaining and settled from the Posted rows', async () => {
    await open(
      [
        row('p', 'loan-principal', 100000),
        row('a', 'loan-payment', 30000),
        row('b', 'loan-payment', 20000),
        row('f', 'loan-forgiveness', 10000),
        row('skipped', 'loan-payment', 5000, { status: 'skipped' }),
        installment('i1', '2026-12-20'),
      ],
      L1,
    );
    const [item] = await listLoans(client, ALL);
    expect(item).toMatchObject({
      started: 100000,
      paid: 50000,
      forgiven: 10000,
      remaining: 40000,
      settled: false,
      nextDue: '2026-12-20',
    });
  });

  it('starts from the Principal when no Principal row exists, and settles at zero', async () => {
    await open([row('a', 'loan-payment', 100000)], L1);
    expect(await getLoan(client, loanId('l1'))).toMatchObject({
      started: 100000,
      remaining: 0,
      settled: true,
      nextDue: null,
    });
  });

  it('reads the next due date of one Loan only when one Loan is asked for', async () => {
    await open(
      [installment('i1', '2026-12-20'), { ...installment('o1', '2026-12-10'), loanId: 'other' }],
      L1,
    );
    const query = vi.spyOn(client, 'query');
    expect((await getLoan(client, loanId('l1')))?.nextDue).toBe('2026-12-20');
    const due = query.mock.calls.find(([sql]) => sql.includes('next_due'));
    expect(due?.[1]).toEqual(['l1']);
  });

  it('ignores rows in another currency and rows of another Loan', async () => {
    await open(
      [
        row('a', 'loan-payment', 1000),
        row('u', 'loan-payment', 9000, { currency: 'USD' as Entry['currency'] }),
        row('o', 'loan-payment', 7000, { loanId: 'other' }),
      ],
      L1,
    );
    expect((await getLoan(client, loanId('l1')))?.paid).toBe(1000);
  });

  it('reads a too-large sum as too large, never as settled', async () => {
    const big = Number.MAX_SAFE_INTEGER - 1;
    await open(
      [row('a', 'loan-payment', big), row('b', 'loan-payment', big), row('c', 'loan-payment', big)],
      L1,
    );
    const item = await getLoan(client, loanId('l1'));
    expect(item).toMatchObject({ paid: TOO_LARGE, remaining: TOO_LARGE, settled: false });
  });

  it('lists open and archived Loans apart, in saved order whatever the pin', async () => {
    await open(
      [],
      L1,
      testLoan({ id: loanId('l2'), name: 'B', sortOrder: 1, isPinned: false }),
      testLoan({ id: loanId('l3'), name: 'C', sortOrder: 2 }),
      testLoan({ id: loanId('l4'), name: 'Old', isArchived: true }),
    );
    const names = async (list: ReturnType<typeof listLoans>) =>
      (await list).map((item) => item.loan.id);
    expect(await names(listLoans(client, ALL))).toEqual(['l1', 'l2', 'l3']);
    expect(await names(listArchivedLoans(client, ALL))).toEqual(['l4']);
  });

  it('follows the Book scope', async () => {
    await open([], L1, testLoan({ id: loanId('l2'), bookId: BIZ }));
    const scoped = await listLoans(client, { kind: 'one', bookId: BIZ });
    expect(scoped.map((item) => item.loan.id)).toEqual(['l2']);
  });

  it('reads back every field a fixture Loan stores', async () => {
    const full = testLoan({
      id: loanId('l9'),
      direction: 'borrowed',
      startMode: 'account',
      accountId: 'cash' as Loan['accountId'],
      planKind: 'installments',
      installmentCount: 6,
      intervalCount: 1,
      intervalUnit: 'monthly',
      firstDueDate: '2027-01-05' as CivilDate,
      monthlyPayment: amount(16667),
      monthlyPaymentIsManual: true,
      countedCategoryId: 'cat-groceries' as Loan['countedCategoryId'],
      interestCategoryId: 'cat-interest' as Loan['interestCategoryId'],
      installmentPaymentAmount: amount(17000),
      source: 'Bank',
      product: 'Car',
      note: 'n',
      colour: 3,
      icon: 'car',
      emoji: null,
      archivedInstallmentCount: 2,
      isPinned: false,
      isArchived: true,
      sortOrder: 4,
    });
    await open([], full);
    expect((await getLoan(client, loanId('l9')))?.loan).toEqual(full);
  });

  it('returns null for a missing Loan', async () => {
    await open([]);
    expect(await getLoan(client, loanId('nope'))).toBeNull();
  });

  it('totals per currency over every Loan, archived and unsettled ones included', async () => {
    await open(
      [row('a', 'loan-payment', 40000), installment('i1', '2026-12-20')],
      L1,
      testLoan({
        id: loanId('l2'),
        direction: 'borrowed',
        principal: amount(5000),
        isArchived: true,
      }),
    );
    expect(await listLoanTotals(client, ALL)).toEqual([
      {
        currency: 'CAD',
        lent: 60000,
        borrowed: 5000,
        lentUnsettled: 1,
        borrowedUnsettled: 1,
        soonestDue: '2026-12-20',
      },
    ]);
  });
});
