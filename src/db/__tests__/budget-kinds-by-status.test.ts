// @vitest-environment node
/** Which kinds a Budget counts, by status and opt-in: the SQL and `budgetCounts` give this list (#700). */
import { type BudgetPolicy, budgetCounts, type Entry, type EntryStatus } from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { budgetCountWhere } from '../repositories/budget-count-sql';
import { BUDGET_COUNT_JOINS } from '../repositories/budget-side-sql';
import { testBudget } from '../testing/budget-fixture';
import { made, openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const PERIOD = {
  from: '2026-12-01' as Entry['occurredOn'],
  to: '2026-12-31' as Entry['occurredOn'],
};
const STATUSES: readonly EntryStatus[] = ['posted', 'scheduled', 'skipped'];
const LOAN_KINDS = ['loan-principal', 'loan-payment', 'loan-forgiveness'] as const;

/** Every kind but a Transfer in every status, the loan kinds with a Category and without. */
const ENTRIES: readonly Entry[] = STATUSES.flatMap((status) => {
  const row = (key: string, over: Partial<Entry>) =>
    made(`${status} ${key}`, '2026-12-14', { status, ...over });
  return [
    row('standard', {}),
    row('balance-correction', { kind: 'balance-correction', categoryId: null }),
    ...LOAN_KINDS.flatMap((kind) => [
      row(kind, { kind, loanId: 'loan-1', categoryId: null }),
      row(`${kind} with category`, { kind, loanId: 'loan-1' }),
    ]),
  ];
});

const LOAN_ROWS = LOAN_KINDS.flatMap((kind) => [kind, `${kind} with category`]);
const PAYMENTS = ['loan-payment', 'loan-payment with category'];

/** [counts corrections, counts loan entries, paid rows that count, waiting rows that count] */
const CASES: readonly [boolean, boolean, readonly string[], readonly string[]][] = [
  [
    false,
    false,
    ['standard', 'loan-payment with category'],
    ['standard', 'loan-payment with category'],
  ],
  [
    true,
    false,
    ['standard', 'balance-correction', 'loan-payment with category'],
    ['standard', 'loan-payment with category'],
  ],
  [false, true, ['standard', ...LOAN_ROWS], ['standard', ...PAYMENTS]],
  [true, true, ['standard', 'balance-correction', ...LOAN_ROWS], ['standard', ...PAYMENTS]],
];

describe('the kinds a Budget counts', () => {
  it.each(CASES)('corrections %s, loan entries %s', async (corrections, loans, paid, waiting) => {
    client = await openLedger(ENTRIES);
    const budget = testBudget({ countBalanceCorrections: corrections, countLoanEntries: loans });
    const check = async (policy: BudgetPolicy, expected: readonly string[]) => {
      const where = budgetCountWhere(budget, PERIOD, policy);
      const rows = await client.query<{ id: string }>(
        `SELECT e.id AS id FROM entries e ${BUDGET_COUNT_JOINS} WHERE ${where.sql}`,
        [...where.params],
      );
      const inDomain = ENTRIES.filter((entry) => budgetCounts(budget, entry, 'expense', policy));
      expect(rows.map((row) => row.id).sort()).toEqual([...expected].sort());
      expect(inDomain.map((entry) => String(entry.id)).sort()).toEqual([...expected].sort());
    };
    await check(
      'realized',
      paid.map((key) => `posted ${key}`),
    );
    await check(
      'scheduled',
      waiting.map((key) => `scheduled ${key}`),
    );
  });
});
