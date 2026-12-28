// @vitest-environment node
import { type Entry, type GoalId, type LoanId } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { CAD, paid, STORED } from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { DbClient } from '../client/db-client';
import { goalSavedTotals } from '../repositories/goals-repository';
import { listLoanFaults } from '../repositories/loan-faults-repository';
import { listLoans, listLoanTotals } from '../repositories/loans-repository';
import { goalStatement, testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cents = (n: number) => n as Entry['amount'];
const WAITING = { status: 'scheduled', dueOn: '2026-12-20' as Entry['dueOn'] } as const;
const SKIPPED = { status: 'skipped' } as const;

describe('only Posted rows count (plan 5.2 D7)', () => {
  it('in the progress of a Goal', async () => {
    const goal = testGoal({ id: 'g1' as GoalId });
    const linked = (id: string, amount: number, over: Partial<Entry> = {}) =>
      made(id, '2026-12-05', {
        goalId: 'g1',
        direction: 'inflow',
        amount: cents(amount),
        ...over,
      });
    client = await openLedger([
      linked('posted', 5000),
      linked('waiting', 700, WAITING),
      linked('skipped', 90, SKIPPED),
    ]);
    await client.transaction([goalStatement(goal)]);
    expect(await goalSavedTotals(client, goal)).toEqual({ saved: 5000 });
  });

  it('in Loan totals', async () => {
    const loan = testLoan({ id: 'l1' as LoanId, principal: cents(100000) });
    const payment = (id: string, amount: number, over: Partial<Entry> = {}) =>
      made(id, '2026-12-05', {
        kind: 'loan-payment',
        loanId: 'l1',
        categoryId: null,
        amount: cents(amount),
        ...over,
      });
    client = await openLedger([
      payment('posted', 30000),
      payment('waiting', 1000, WAITING),
      payment('skipped', 2000, SKIPPED),
    ]);
    await client.transaction([loanStatement(loan)]);
    expect((await listLoans(client, { kind: 'all' }))[0]).toMatchObject({
      paid: 30000,
      remaining: 70000,
    });
    expect(await listLoanTotals(client, { kind: 'all' })).toMatchObject([
      { currency: 'CAD', lent: 70000, borrowed: 0 },
    ]);
  });

  it('in the figures of a Loan fault', async () => {
    const { loan, rows } = STORED.doubledRespread;
    const all = [
      ...rows,
      paid('posted', { currency: CAD }),
      paid('skipped', { currency: CAD, status: 'skipped' }),
    ];
    client = await openLedger([]);
    await client.transaction([
      loanStatement({ ...loan, id: 'twice' as LoanId }),
      ...entrySeed(all.map((row) => ({ ...row, loanId: 'twice' }))),
    ]);
    // 1000.00 lent, one Posted payment of 250.00; two waiting plans of 4 × 250.00.
    expect(await listLoanFaults(client)).toMatchObject([
      { fault: { kind: 'doubled', left: 75000, waiting: 200000, made: 1 } },
    ]);
  });
});
