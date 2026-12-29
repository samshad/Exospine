// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  type Budget,
  budgetCounts,
  budgetFitsEntry,
  type CivilDate,
  DEFAULT_ACCOUNT_ID,
  EMPTY_FILTER,
  encodeEntriesCsv,
  type Entry,
  ENTRY_FILTER_TYPES,
  type EntryStatus,
  filteredTotals,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import {
  getAccountBalanceOn,
  listAccountPeriodEntries,
} from '../repositories/account-stats-repository';
import { budgetCountWhere } from '../repositories/budget-count-sql';
import { BUDGET_COUNT_JOINS, budgetFitWhere } from '../repositories/budget-side-sql';
import { listCountedNow } from '../repositories/counted-balance-repository';
import { listAllEntriesForExport } from '../repositories/csv-export-repository';
import { listFilteredKeys } from '../repositories/filtered-entries';
import { filteredBreakdownGroups, filteredTotalGroups } from '../repositories/filtered-totals';
import { goalSavedWhere } from '../repositories/goals-repository';
import { withLoanAmounts } from '../repositories/loan-totals-sql';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { testBudget } from '../testing/budget-fixture';
import { testGoal } from '../testing/goal-fixture';
import { loanStatement, testLoan } from '../testing/loan-fixture';
import { EVERY_KIND, KIND_DECISIONS, ofKind, realOfKind } from './entry-kinds-table';
import { openLedger } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const PERIOD = { from: '2026-12-01' as CivilDate, to: '2026-12-31' as CivilDate };
const STATUSES: readonly EntryStatus[] = ['posted', 'scheduled'];
const OPT_INS = [false, true] as const;

/** Every kind, with and without a Category, Posted and waiting. */
const ROWS: readonly Entry[] = EVERY_KIND.flatMap(([kind]) =>
  STATUSES.flatMap((status) => [
    ofKind(kind, { status }, `bare-${kind}-${status}`),
    ofKind(
      kind,
      { status, categoryId: realOfKind('standard').categoryId },
      `cat-${kind}-${status}`,
    ),
  ]),
);

const ids = (rows: readonly { readonly id: string }[]) => rows.map((row) => row.id).sort();

async function matching(sql: string, params: readonly unknown[]): Promise<string[]> {
  return ids(await client.query<{ id: string }>(sql, params as string[]));
}

describe('every kind of Entry, TypeScript against SQL (#706)', () => {
  it.each(OPT_INS)('counts the same rows for a Budget, opt-ins %s', async (optIn) => {
    client = await openLedger(ROWS);
    const budget: Budget = testBudget({
      countBalanceCorrections: optIn,
      countLoanEntries: optIn,
      countGoalDeposits: optIn,
    });
    for (const policy of ['realized', 'scheduled'] as const) {
      const where = budgetCountWhere(budget, PERIOD, policy);
      const read = await matching(
        `SELECT e.id FROM entries e ${BUDGET_COUNT_JOINS} WHERE ${where.sql}`,
        where.params,
      );
      const expected = ROWS.filter((e) =>
        budgetCounts(budget, e, e.categoryId === null ? null : 'expense', policy),
      );
      expect(read).toEqual(ids(expected));
    }
  });

  it('puts the same rows on a Budget the person fills', async () => {
    client = await openLedger(ROWS);
    const budget = testBudget({ kind: 'manual' });
    const fit = budgetFitWhere(budget);
    const read = await matching(
      `SELECT e.id FROM entries e ${BUDGET_COUNT_JOINS} WHERE ${fit.sql}`,
      fit.params,
    );
    const expected = ROWS.filter((entry) =>
      budgetFitsEntry(
        { entry, categoryKind: entry.categoryId === null ? null : 'expense' },
        budget,
      ),
    );
    expect(read).toEqual(ids(expected));
  });

  it.each(EVERY_KIND)('%s: moves the balance before a count', async (kind) => {
    const count = ofKind(
      'balance-correction',
      { occurredOn: PERIOD.to, direction: 'inflow' },
      'count',
    );
    client = await openLedger([realOfKind(kind), count]);
    await client.transaction([accountStatement(testAccount({ id: DEFAULT_ACCOUNT_ID }))]);
    const [now] = await listCountedNow(client, PERIOD.to);
    expect(now).toMatchObject({ id: 'count', sumBefore: -1200, balanceOnDate: 0 });
  });

  it.each(EVERY_KIND)('%s: totals, the return and the balance', async (kind, decided) => {
    client = await openLedger([realOfKind(kind)]);
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const totals = filteredTotals(await filteredTotalGroups(client, EMPTY_FILTER, ctx))[0];
    expect(totals?.expense ?? 0).toBe(decided.side ? 1200 : 0);

    const report = { bookIds: null, tax: { kind: 'any' }, taxRate: null } as const;
    const reportCtx = await sqlContext(client, ALL_BOOKS_SCOPE, report);
    const groups = await filteredBreakdownGroups(client, EMPTY_FILTER, reportCtx);
    expect(groups.length > 0).toBe(decided.side);

    const counted = await sqlContext(client, ALL_BOOKS_SCOPE, {
      ...report,
      kinds: EVERY_KIND.flatMap(([one]) => (KIND_DECISIONS[one].inReturn ? [one] : [])),
    });
    const returned = await filteredBreakdownGroups(client, EMPTY_FILTER, counted);
    expect(returned.length > 0).toBe(decided.inReturn);

    // Money moved, whatever the kind.
    const balance = await getAccountBalanceOn(client, DEFAULT_ACCOUNT_ID, PERIOD.to);
    expect(balance).toBe(-1200);
    const inPeriod = await listAccountPeriodEntries(client, DEFAULT_ACCOUNT_ID, {
      kind: 'all-time',
      from: null,
      to: null,
    });
    expect(inPeriod.map((e) => e.kind)).toEqual([kind]);
  });

  it.each(EVERY_KIND)('%s: the Entry type choices', async (kind, decided) => {
    client = await openLedger([realOfKind(kind)]);
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const shownBy: string[] = [];
    for (const type of ENTRY_FILTER_TYPES) {
      const groups = await filteredTotalGroups(client, { ...EMPTY_FILTER, types: [type] }, ctx);
      if (groups.length > 0) shownBy.push(type);
    }
    expect(shownBy).toEqual(decided.filterType === null ? [] : [decided.filterType]);
  });

  it.each(EVERY_KIND)('%s: once scheduled, the list finds it by its schedule', async (kind) => {
    client = await openLedger([
      realOfKind(kind, { status: 'scheduled', scheduleKind: 'upcoming' }),
    ]);
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const found = async (type: 'normal' | 'upcoming') => {
      const filter = { ...EMPTY_FILTER, statuses: ['scheduled' as const], types: [type] };
      return (await listFilteredKeys(client, filter, ctx)).length;
    };
    expect({ normal: await found('normal'), upcoming: await found('upcoming') }).toEqual({
      normal: 0,
      upcoming: 1,
    });
  });

  it.each(EVERY_KIND)('%s: Goals, Loans and the CSV export', async (kind, decided) => {
    const goal = testGoal({ currency: realOfKind(kind).currency });
    const loan = testLoan({ currency: goal.currency });
    client = await openLedger([
      realOfKind(kind, { goalId: goal.id, direction: 'inflow', loanId: loan.id }),
    ]);
    await client.transaction([loanStatement(loan)]);

    const saved = goalSavedWhere(goal);
    const toGoal = await matching(`SELECT e.id FROM entries e WHERE ${saved.sql}`, saved.params);
    expect(toGoal.length).toBe(decided.goal ? 1 : 0);

    const [amounts] = await withLoanAmounts(client, [loan]);
    const isLoanRow = kind.startsWith('loan-');
    expect(JSON.stringify(amounts).includes('1200')).toBe(isLoanRow);

    const [row] = await listAllEntriesForExport(client);
    expect(row?.entry.kind).toBe(kind);
    expect(encodeEntriesCsv(row === undefined ? [] : [row])).toContain(kind);
  });
});
