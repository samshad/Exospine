// @vitest-environment node
import { type BudgetId, type CategoryId, type CivilDate, type Entry, TOO_LARGE } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { budgetTotals, listCountedPage } from '../repositories/budget-totals-repository';
import { ENTRY_PAGE_SIZE } from '../repositories/entries-repository';
import { testBudget } from '../testing/budget-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const PERIOD = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const budget = testBudget({ id: 'b1' as BudgetId });
const SALARY = 'cat-salary' as CategoryId;
const amount = (n: number) => n as Entry['amount'];

describe('budgetTotals', () => {
  it('splits Posted from Scheduled and leaves out other periods and Skipped (story 40)', async () => {
    client = await openLedger([
      made('a', '2026-12-02', { amount: amount(100) }),
      made('b', '2026-12-30', { amount: amount(200) }),
      made('plan', '2026-12-10', { amount: amount(400), status: 'scheduled' }),
      made('skip', '2026-12-11', { amount: amount(800), status: 'skipped' }),
      made('old', '2026-11-30', { amount: amount(1600) }),
    ]);
    expect(await budgetTotals(client, budget, PERIOD)).toEqual({ realized: 300, scheduled: 400 });
  });

  it('is zero with nothing counted', async () => {
    client = await openLedger([]);
    expect(await budgetTotals(client, budget, PERIOD)).toEqual({ realized: 0, scheduled: 0 });
  });

  it('lets a Refund reduce the total, even below zero (story 42)', async () => {
    client = await openLedger([
      made('spend', '2026-12-02', { amount: amount(1000) }),
      made('refund', '2026-12-03', { amount: amount(3000), direction: 'inflow' }),
    ]);
    expect((await budgetTotals(client, budget, PERIOD)).realized).toBe(-2000);
  });

  it('lets a Refund reduce an income total (story 42)', async () => {
    const income = testBudget({ id: 'b2' as BudgetId, side: 'income' });
    client = await openLedger([
      made('pay', '2026-12-02', { amount: amount(500), categoryId: SALARY, direction: 'inflow' }),
      made('back', '2026-12-03', { amount: amount(200), categoryId: SALARY, direction: 'outflow' }),
    ]);
    await client.transaction([
      {
        sql: `INSERT INTO categories (id, name, kind, parent_id, created_at, updated_at) VALUES ('cat-salary', 'Salary', 'income', NULL, 0, 0)`,
        params: [],
      },
    ]);
    expect((await budgetTotals(client, income, PERIOD)).realized).toBe(300);
  });

  it('reads a total past 2^53 - 1 as too large', async () => {
    const huge = 9_000_000_000_000_000;
    client = await openLedger([
      made('h1', '2026-12-02', { amount: amount(huge) }),
      made('h2', '2026-12-03', { amount: amount(huge) }),
    ]);
    expect((await budgetTotals(client, budget, PERIOD)).realized).toBe(TOO_LARGE);
  });
});

describe('a loan payment with interest (stories 72, 73)', () => {
  const on = testBudget({ id: 'b1' as BudgetId, countLoanEntries: true });
  const payment = (status: Entry['status']) =>
    made('pay', '2026-12-05', {
      status,
      kind: 'loan-payment',
      loanId: 'loan-1',
      categoryId: 'cat-bank' as CategoryId,
      amount: amount(88000),
      loanInterestAmount: amount(4667),
    });

  it('spends all $880.00 with "Loan entries" on, and lists the row once', async () => {
    client = await openLedger([payment('posted')]);
    expect(await budgetTotals(client, on, PERIOD)).toEqual({ realized: 88000, scheduled: 0 });
    const page = await listCountedPage(client, on, PERIOD, null);
    expect(page.entries.map((e) => [e.id, e.amount])).toEqual([['pay', 88000]]);
  });

  it('has all $880.00 still to come for a waiting one', async () => {
    client = await openLedger([payment('scheduled')]);
    expect(await budgetTotals(client, on, PERIOD)).toEqual({ realized: 0, scheduled: 88000 });
  });
});

describe('listCountedPage', () => {
  it('lists Posted counted Entries only, newest first (stories 53, 54)', async () => {
    client = await openLedger([
      made('old', '2026-12-02'),
      made('new', '2026-12-20'),
      made('mid', '2026-12-10'),
      made('plan', '2026-12-15', { status: 'scheduled' }),
      made('other-month', '2026-11-15'),
    ]);
    const page = await listCountedPage(client, budget, PERIOD, null);
    expect(page.entries.map((e) => e.id)).toEqual(['new', 'mid', 'old']);
    expect(page.next).toBeNull();
  });

  it('pages by keyset without a gap or a repeat', async () => {
    const total = ENTRY_PAGE_SIZE + 5;
    const entries = Array.from({ length: total }, (_, i) =>
      made(`e${String(i).padStart(3, '0')}`, `2026-12-${String(1 + (i % 28)).padStart(2, '0')}`),
    );
    client = await openLedger(entries);
    const first = await listCountedPage(client, budget, PERIOD, null);
    expect(first.entries).toHaveLength(ENTRY_PAGE_SIZE);
    expect(first.next).not.toBeNull();
    const second = await listCountedPage(client, budget, PERIOD, first.next);
    expect(second.entries).toHaveLength(5);
    expect(second.next).toBeNull();
    const seen = [...first.entries, ...second.entries].map((e) => e.id);
    expect(new Set(seen).size).toBe(total);
  });
});
