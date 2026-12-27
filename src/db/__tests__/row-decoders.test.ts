// @vitest-environment node
import {
  type Budget,
  type BudgetId,
  type BudgetLimit,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type Entry,
  HOME_BOOK_ID,
  type LoanId,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import { STORED } from '../../domain/loans/__tests__/loan-fault-fixtures';
import type { DbClient, SqlValue } from '../client/db-client';
import { listLoanFaults } from '../repositories/loan-faults-repository';
import {
  parseStampMap,
  planLoanRepair,
  readLoanRepair,
} from '../repositories/loan-repair-repository';
import { LOAN_COLUMN_KINDS } from '../repositories/loan-row';
import {
  budgetPayloadFromJson,
  budgetPayloadToJson,
} from '../repositories/recently-deleted-budget-payload';
import { loanRow, loanStatement, testLoan } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { openLedger } from './overview-fixture';

let client: DbClient | null = null;
afterEach(async () => {
  await client?.close();
  client = null;
});

describe('parseStampMap', () => {
  it('reads a good map in its stored order', () => {
    expect(parseStampMap('{"b":2,"a":1}')).toEqual([
      { id: 'b', updatedAt: 2 },
      { id: 'a', updatedAt: 1 },
    ]);
    expect(parseStampMap('{}')).toEqual([]);
  });

  it.each([
    ['broken text', '{"broken'],
    ['a list', '[1]'],
    ['null', 'null'],
    ['a text as a stamp', '{"a":1,"b":"2"}'],
    ['a stamp that is not whole', '{"a":1.5}'],
    ['a blank id', '{"a":1,"":2}'],
    ['an id of another shape', '{"a b":1}'],
  ])('refuses the whole map for %s', (_, json) => {
    expect(parseStampMap(json)).toBeNull();
  });
});

/** Stores the Loan `l1` with `rows`. */
async function store(loan: ReturnType<typeof testLoan>, rows: readonly Entry[]) {
  client = await openLedger([]);
  await client.transaction([
    loanStatement(loan),
    ...entrySeed(rows.map((row) => ({ ...row, loanId: loan.id }))),
  ]);
  return client;
}

describe('planLoanRepair on a damaged stamp', () => {
  it('answers `changed` and plans nothing', async () => {
    const { loan, rows } = STORED.doubledRespread;
    const db = await store({ ...loan, id: 'l1' as LoanId }, rows);
    const seen = (await readLoanRepair(db, 'l1' as LoanId))?.choice.options[0];
    if (seen === undefined) throw new Error('no way out');
    const stays = seen.stays.rows[0];
    if (stays === undefined) throw new Error('no row stays');
    await db.transaction([
      { sql: `UPDATE entries SET updated_at = 'late' WHERE id = ?`, params: [stays.id] },
    ]);
    const again = (await readLoanRepair(db, 'l1' as LoanId))?.choice.options[0];
    if (again === undefined) throw new Error('no way out');
    const planned = await planLoanRepair(
      db,
      { loanId: 'l1' as LoanId, seen: again },
      'g1',
      utcMillis(9000),
    );
    expect(planned).toEqual({ kind: 'changed' });
  });
});

/** A lent Loan with a payment on the wrong side: stored wrong, so `listLoanFaults` names it. */
const wrongSide = () =>
  store(testLoan(), [
    loanRow('p1', 'loan-1' as LoanId, 'loan-principal', 100000, { direction: 'outflow' }),
    loanRow('p2', 'loan-1' as LoanId, 'loan-payment', 100, { direction: 'outflow' }),
  ]);

describe('the Loan read with its faults', () => {
  it('is found with null in every column that may be null', async () => {
    const db = await wrongSide();
    const [row] = await db.query<Record<string, SqlValue>>('SELECT * FROM loans');
    const nullable = Object.entries(LOAN_COLUMN_KINDS).filter(([, kind]) => kind.endsWith('?'));
    expect(nullable.map(([column]) => row?.[column])).toEqual(nullable.map(() => null));
    expect((await listLoanFaults(db)).map(({ loan }) => loan)).toEqual([testLoan()]);
  });

  it('is left out when a stored column holds the wrong type', async () => {
    const db = await wrongSide();
    await db.transaction([{ sql: `UPDATE loans SET installment_count = 'many'`, params: [] }]);
    expect(await listLoanFaults(db)).toEqual([]);
  });
});

const budget: Budget = {
  id: 'b1' as BudgetId,
  name: 'Food',
  currency: 'CAD' as CurrencyCode,
  bookId: HOME_BOOK_ID,
  kind: 'manual',
  side: 'expense',
  amount: 50000 as MinorUnits,
  limitMode: 'fixed',
  periodUnit: 'monthly',
  periodLength: 1,
  startDate: '2026-12-01' as CivilDate,
  endDate: null,
  accountIds: [],
  includedCategoryIds: ['c1' as CategoryId],
  excludedCategoryIds: [],
  countBalanceCorrections: false,
  countLoanEntries: true,
  countGoalDeposits: false,
  colour: null,
  isPinned: true,
  isArchived: false,
  sortOrder: 2,
};
const limit: BudgetLimit = {
  budgetId: budget.id,
  categoryId: 'c1' as CategoryId,
  limitAmount: 2000 as MinorUnits,
  limitShare: null,
};
const payload = {
  type: 'budget',
  budget,
  limits: [limit],
  manualEntryIds: ['e1'],
  excludedEntryIds: [],
} as unknown as Parameters<typeof budgetPayloadToJson>[0];
const written = budgetPayloadToJson(payload);

interface Stored {
  budget: Record<string, unknown>;
  limits: Record<string, unknown>[];
}

/** The written payload after `damage`, as it is read back. */
function readBack(damage: (stored: Stored) => void) {
  const stored = JSON.parse(written) as Stored & Record<string, unknown>;
  damage(stored);
  return budgetPayloadFromJson(stored);
}

describe('the Budget item payload', () => {
  it('goes out and in the same', () => {
    const read = readBack(() => undefined);
    expect(read).toEqual(payload);
    expect(read && budgetPayloadToJson(read)).toBe(written);
  });

  it('refuses a wrong amount type, a missing column and a wrong limit', () => {
    expect(readBack((s) => (s.budget.amount = '500'))).toBeNull();
    expect(readBack((s) => delete s.budget.sort_order)).toBeNull();
    expect(readBack((s) => delete s.budget.end_date)).toBeNull();
    expect(readBack((s) => (s.budget.colour = 'red'))).toBeNull();
    expect(readBack((s) => (s.limits = [{ ...s.limits[0], limit_share: '1' }]))).toBeNull();
    expect(readBack((s) => delete s.limits[0]?.limit_amount)).toBeNull();
  });
});
