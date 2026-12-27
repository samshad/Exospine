// @vitest-environment node
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  type EntryId,
  type Loan,
  type LoanId,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { readLoanRows } from '../repositories/loan-rows-read';
import {
  archiveLoanStatements,
  createLoanStatements,
  restoreLoanStatements,
} from '../repositories/loan-writes-repository';
import { getLoan } from '../repositories/loans-repository';
import { createMemoryClient } from '../testing/memory-client';
import { migrate } from '../schema/migrate';
import { testLoan } from '../testing/loan-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const NOW = utcMillis(5000);
const date = (value: string) => value as CivilDate;
let counter = 0;
const nextId = () => `e${String((counter += 1))}` as EntryId;

const PLAN = {
  planKind: 'installments',
  installmentCount: 3,
  intervalCount: 1,
  intervalUnit: 'monthly',
  firstDueDate: date('2027-01-15'),
} as const;

interface LoanEntryRow extends Record<string, string | number | null> {
  kind: string;
  status: string;
  direction: string;
  amount: number;
  occurred_on: string;
  due_on: string | null;
  title: string;
  account_id: string | null;
  category_id: string | null;
  schedule_kind: string | null;
}

async function create(loan: Loan) {
  client = await createMemoryClient();
  await migrate(client);
  await client.transaction(createLoanStatements(loan, date('2026-12-01'), nextId, NOW));
}
async function stored() {
  const found = await getLoan(client, 'loan-1' as LoanId);
  if (found === null) throw new Error('missing loan');
  return found;
}
const rows = () =>
  client.query<LoanEntryRow>(
    `SELECT kind, status, direction, amount, occurred_on, due_on, title, account_id, category_id,
      schedule_kind FROM entries WHERE loan_id = 'loan-1' ORDER BY occurred_on, id`,
  );

describe('createLoanStatements', () => {
  it('writes a Flexible Loan with only its Principal row, on the start date, titled by name', async () => {
    await create(testLoan({ targetDate: date('2027-06-01') }));
    expect(await rows()).toEqual([
      expect.objectContaining({
        kind: 'loan-principal',
        status: 'posted',
        direction: 'outflow',
        amount: 100000,
        occurred_on: '2026-12-01',
        title: 'Loan to Sam',
        account_id: null,
        category_id: null,
      }),
    ]);
    expect((await getLoan(client, 'loan-1' as LoanId))?.loan.targetDate).toBe('2027-06-01');
  });

  it('writes the Loan, its Principal row and its Installments in one write, the Loan last in order', async () => {
    client = await createMemoryClient();
    await migrate(client);
    await client.transaction(
      createLoanStatements(testLoan({ id: 'a' as LoanId }), date('2026-12-01'), nextId, NOW),
    );
    await client.transaction(
      createLoanStatements(
        testLoan({ ...PLAN, id: 'loan-1' as LoanId }),
        date('2026-12-01'),
        nextId,
        NOW,
      ),
    );
    const found = await rows();
    const installments = found.filter((row) => row.kind === 'loan-payment');
    expect(installments.map((row) => row.due_on)).toEqual([
      '2027-01-15',
      '2027-02-15',
      '2027-03-15',
    ]);
    expect(installments.reduce((sum, row) => sum + row.amount, 0)).toBe(100000);
    expect(installments[0]).toMatchObject({
      status: 'scheduled',
      schedule_kind: 'upcoming',
      direction: 'inflow',
      occurred_on: '2027-01-15',
      title: 'Loan to Sam',
    });
    const loans = await client.query<{ id: string; sort_order: number }>(
      'SELECT id, sort_order FROM loans ORDER BY sort_order',
    );
    expect(loans).toEqual([
      { id: 'a', sort_order: 0 },
      { id: 'loan-1', sort_order: 1 },
    ]);
  });

  it('gives the Principal row and Installments of an Account Loan its account, and no Category', async () => {
    await create(
      testLoan({
        ...PLAN,
        startMode: 'account',
        accountId: 'acc' as AccountId,
        direction: 'borrowed',
      }),
    );
    for (const row of await rows()) {
      expect(row.account_id).toBe('acc');
      expect(row.category_id).toBeNull();
    }
    expect((await rows()).map((row) => row.direction)).toEqual([
      'inflow',
      'outflow',
      'outflow',
      'outflow',
    ]);
  });

  it('gives each Installment of a No-account Loan its counted Category and no account', async () => {
    await create(testLoan({ ...PLAN, countedCategoryId: 'cat' as CategoryId }));
    const found = await rows();
    expect(
      found.filter((row) => row.kind === 'loan-payment').map((row) => row.category_id),
    ).toEqual(['cat', 'cat', 'cat']);
    expect(found.every((row) => row.account_id === null)).toBe(true);
    expect(found[0]?.category_id).toBeNull();
  });
});

describe('archive and restore', () => {
  it('archive removes the waiting Installments with a Delete Marker each, stores their count and unpins', async () => {
    await create(testLoan(PLAN));
    const current = await stored();
    const found = await readLoanRows(client, 'loan-1' as LoanId);
    await client.transaction(archiveLoanStatements(current.loan, found.waiting, 'g1', NOW));
    expect((await rows()).map((row) => row.kind)).toEqual(['loan-principal']);
    const archived = await getLoan(client, 'loan-1' as LoanId);
    expect(archived?.loan).toMatchObject({
      isArchived: true,
      isPinned: false,
      archivedInstallmentCount: 3,
    });
    const markers = await client.query<{ id: string }>(
      `SELECT id FROM delete_markers WHERE table_name = 'entries' ORDER BY id`,
    );
    expect(markers).toHaveLength(3);
    expect(markers[0]?.id).toMatch(/^loan-plan:g1:entries:/);
  });

  it('restore with the plan spreads what is left over the stored count; without it the Loan is Flexible', async () => {
    await create(testLoan(PLAN));
    const first = await stored();
    const found = await readLoanRows(client, 'loan-1' as LoanId);
    await client.transaction(archiveLoanStatements(first.loan, found.waiting, 'g1', NOW));
    const archived = await stored();
    await client.transaction(
      restoreLoanStatements(
        { current: archived, rows: await readLoanRows(client, 'loan-1' as LoanId) },
        { firstOn: date('2027-05-01'), withPlan: true },
        'g2',
        nextId,
        NOW,
      ),
    );
    const restored = await getLoan(client, 'loan-1' as LoanId);
    expect(restored?.loan).toMatchObject({
      isArchived: false,
      isPinned: true,
      planKind: 'installments',
    });
    const waiting = (await rows()).filter((row) => row.kind === 'loan-payment');
    expect(waiting.map((row) => row.due_on)).toEqual(['2027-05-01', '2027-06-01', '2027-07-01']);
    expect(waiting.reduce((sum, row) => sum + row.amount, 0)).toBe(100000);
  });
});
