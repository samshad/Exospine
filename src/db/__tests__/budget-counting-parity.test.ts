// @vitest-environment node
import {
  type AccountId,
  type BreakdownSlice,
  type Budget,
  budgetAmount,
  type BudgetId,
  type BudgetPolicy,
  budgetCounts,
  type BookId,
  type Category,
  type CategoryId,
  type CurrencyCode,
  type Entry,
  type EntryStatus,
  kindOf,
  LAST_CIVIL_DATE,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { budgetCategoryTotals, budgetDayTotals } from '../repositories/budget-chart-repository';
import { budgetCountWhere, budgetSpanCountWhere } from '../repositories/budget-count-sql';
import { BUDGET_COUNT_JOINS, BUDGET_SIGNED_AMOUNT } from '../repositories/budget-side-sql';
import { budgetTotals, listCountedPage } from '../repositories/budget-totals-repository';
import { testBudget } from '../testing/budget-fixture';
import { made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const PERIOD = {
  from: '2026-12-01' as Budget['startDate'],
  to: '2026-12-31' as Budget['startDate'],
};
const id = (value: string) => value as CategoryId;
const BIZ = 'biz' as BookId;
const OTHER_ACCOUNT = 'acct-2' as AccountId;
const USD = 'USD' as CurrencyCode;

const CATEGORIES: Category[] = [
  { id: id('cat-groceries'), kind: 'expense', parentId: null },
  { id: id('cat-dining'), kind: 'expense', parentId: null },
  { id: id('cat-fast'), kind: 'expense', parentId: id('cat-dining') },
  { id: id('cat-salary'), kind: 'income', parentId: null },
].map((c) => ({
  ...c,
  name: c.id,
  colour: null,
  icon: null,
  emoji: null,
  sortOrder: 0,
  isArchived: false,
})) as Category[];

const day = (date: string, over: Partial<Entry>, key: string) => made(key, date, over);

/** One list that hits every clause of 02 §4.6.1 to 4.6.3, in and out of the period. */
function fixtures(): Entry[] {
  const status = (s: EntryStatus) => ({ status: s });
  return [
    day('2026-12-05', {}, 'plain'),
    day('2026-12-01', {}, 'first-day'),
    day('2026-12-31', {}, 'last-day'),
    day('2026-11-30', {}, 'day-before'),
    day('2027-01-01', {}, 'day-after'),
    day('2026-12-06', { categoryId: id('cat-dining') }, 'dining'),
    day('2026-12-06', { categoryId: id('cat-dining'), subcategoryId: id('cat-fast') }, 'fast-food'),
    day('2026-12-07', { categoryId: id('cat-salary'), direction: 'inflow' }, 'salary'),
    day('2026-12-08', { direction: 'inflow' }, 'refund'),
    day('2026-12-08', { categoryId: id('cat-salary') }, 'income-refund'),
    day('2026-12-09', { categoryId: null }, 'no-category-out'),
    day('2026-12-09', { categoryId: null, direction: 'inflow' }, 'no-category-in'),
    day('2026-12-09', { categoryId: id('cat-ghost') }, 'unknown-category'),
    day('2026-12-10', { currency: USD }, 'usd'),
    day('2026-12-10', { bookId: BIZ }, 'biz'),
    day('2026-12-11', { accountId: OTHER_ACCOUNT }, 'other-account'),
    ...transferHalves('tg', '2026-12-12'),
    day('2026-12-12', { kind: 'balance-correction', categoryId: null }, 'correction'),
    day(
      '2026-12-12',
      { ...status('scheduled'), kind: 'balance-correction', categoryId: null },
      'correction-waiting',
    ),
    day('2026-12-13', { loanId: 'loan-1' }, 'loan'),
    day(
      '2026-12-13',
      { loanId: 'loan-1', kind: 'loan-payment', categoryId: null },
      'loan-pay-none',
    ),
    day('2026-12-13', { loanId: 'loan-1', kind: 'loan-payment' }, 'loan-pay-cat'),
    day('2026-12-13', { loanId: 'loan-1', kind: 'loan-principal' }, 'loan-principal'),
    day('2026-12-13', { loanId: 'loan-1', kind: 'loan-forgiveness' }, 'loan-forgive'),
    day('2026-12-13', { goalId: 'goal-1' }, 'goal'),
    day(
      '2026-12-14',
      { ...status('scheduled'), loanId: 'loan-1', kind: 'loan-forgiveness' },
      'loan-forgive-waiting',
    ),
    day('2026-12-14', status('scheduled'), 'scheduled'),
    day('2026-12-14', { ...status('scheduled'), categoryId: id('cat-dining') }, 'scheduled-dining'),
    day('2026-12-15', status('skipped'), 'skipped'),
    day('2026-12-16', { excludedBudgetIds: ['b-main'] }, 'excluded-here'),
    day('2026-12-16', { excludedBudgetIds: ['b-other'] }, 'excluded-elsewhere'),
    day('2026-12-17', { manualBudgetId: 'b-manual' }, 'manual-here'),
    day('2026-12-17', { manualBudgetId: 'b-other' }, 'manual-elsewhere'),
    day('2026-12-17', { manualBudgetId: 'b-manual', status: 'scheduled' }, 'manual-scheduled'),
  ];
}

/** Loan Payments of 880.00 with interest: what the table of figures of the plan needs. */
function interestRows(): Entry[] {
  const payment = (key: string, over: Partial<Entry> = {}) =>
    day(
      '2026-12-18',
      {
        kind: 'loan-payment',
        loanId: 'loan-1',
        amount: 88000 as Entry['amount'],
        loanInterestAmount: 4667 as Entry['amount'],
        ...over,
      },
      key,
    );
  return [
    payment('int-groceries'),
    payment('int-dining', { categoryId: id('cat-dining') }),
    payment('int-waiting', { status: 'scheduled' }),
    payment('int-only', { loanInterestAmount: 88000 as Entry['amount'] }),
    payment('int-manual', { manualBudgetId: 'b-manual' }),
    payment('int-no-account', { accountId: null }),
    payment('int-lent', { categoryId: id('cat-salary'), direction: 'inflow' }),
  ];
}

const allRows = () => [...fixtures(), ...interestRows()];

const named = (over: Partial<Budget>): Budget => testBudget({ id: 'b-main' as BudgetId, ...over });

const BUDGETS: [string, Budget][] = [
  ['expense Side', named({})],
  ['income Side', named({ side: 'income' })],
  ['included main Category', named({ includedCategoryIds: [id('cat-dining')] })],
  ['included Subcategory', named({ includedCategoryIds: [id('cat-fast')] })],
  ['excluded main Category', named({ excludedCategoryIds: [id('cat-groceries')] })],
  ['excluded Subcategory', named({ excludedCategoryIds: [id('cat-fast')] })],
  [
    'included and excluded',
    named({ includedCategoryIds: [id('cat-dining')], excludedCategoryIds: [id('cat-fast')] }),
  ],
  ['listed Accounts', named({ accountIds: [OTHER_ACCOUNT] })],
  ['Balance Corrections on', named({ countBalanceCorrections: true })],
  ['Loan entries on', named({ countLoanEntries: true })],
  ['Goal deposits on', named({ countGoalDeposits: true })],
  [
    'all opt-ins on',
    named({ countBalanceCorrections: true, countLoanEntries: true, countGoalDeposits: true }),
  ],
  ['Manual', named({ kind: 'manual', id: 'b-manual' as BudgetId })],
  [
    'Manual with lists ignored',
    named({
      kind: 'manual',
      id: 'b-manual' as BudgetId,
      accountIds: [OTHER_ACCOUNT],
      excludedCategoryIds: [id('cat-groceries')],
    }),
  ],
  [
    'Loan entries on, dining included',
    named({ countLoanEntries: true, includedCategoryIds: [id('cat-dining')] }),
  ],
  [
    'Loan entries on, groceries excluded',
    named({ countLoanEntries: true, excludedCategoryIds: [id('cat-groceries')] }),
  ],
  ['Loan entries on, income Side', named({ countLoanEntries: true, side: 'income' })],
  [
    'Loan entries on, Manual',
    named({ countLoanEntries: true, kind: 'manual', id: 'b-manual' as BudgetId }),
  ],
  [
    'Loan entries on, listed Accounts',
    named({ countLoanEntries: true, accountIds: [OTHER_ACCOUNT] }),
  ],
  ['another currency', named({ currency: USD })],
  ['another Book', named({ bookId: BIZ })],
];

/** The Ledger with the fixture Categories (`openLedger` seeds only Groceries). */
async function openFixtureLedger(entries: readonly Entry[]): Promise<DbClient> {
  const ledger = await openLedger(entries);
  await ledger.transaction(
    CATEGORIES.filter((c) => c.id !== id('cat-groceries')).map((c) => ({
      sql: 'INSERT INTO categories (id, name, kind, parent_id, created_at, updated_at) VALUES (?, ?, ?, ?, 0, 0)',
      params: [c.id, c.name, c.kind, c.parentId],
    })),
  );
  return ledger;
}

async function sqlIds(budget: Budget, policy: BudgetPolicy): Promise<string[]> {
  const where = budgetCountWhere(budget, PERIOD, policy);
  const rows = await client.query<{ id: string }>(
    `SELECT DISTINCT e.id AS id FROM entries e ${BUDGET_COUNT_JOINS} WHERE ${where.sql} ORDER BY e.id`,
    [...where.params],
  );
  return rows.map((row) => row.id);
}

function domainIds(entries: readonly Entry[], budget: Budget, policy: BudgetPolicy): string[] {
  return counted(entries, budget, policy).map((e) => e.id as string);
}

function counted(entries: readonly Entry[], budget: Budget, policy: BudgetPolicy): Entry[] {
  const kind = kindOf(CATEGORIES);
  return entries
    .filter((e) => e.occurredOn >= PERIOD.from && e.occurredOn <= PERIOD.to)
    .filter((e) => budgetCounts(budget, e, kind(e), policy))
    .sort((a, b) => (a.id < b.id ? -1 : 1));
}

/**
 * The rows a Budget reads in `e`: a payment with interest is its interest, and the Loan part
 * without a Category.
 */
function parts(e: Entry): Entry[] {
  const interest = e.loanInterestAmount;
  if (interest === null || interest === e.amount) return [e];
  const rest = { categoryId: null, subcategoryId: null, loanInterestAmount: null };
  return [
    { ...e, amount: interest, loanInterestAmount: null },
    { ...e, ...rest, amount: (e.amount - interest) as Entry['amount'] },
  ];
}

/** Each counted Entry with what it adds: `BUDGET_SIGNED_AMOUNT` against `budgetAmount`. */
async function sqlSigned(budget: Budget, policy: BudgetPolicy): Promise<[string, number][]> {
  const where = budgetCountWhere(budget, PERIOD, policy);
  const rows = await client.query<{ id: string; signed: number }>(
    `SELECT e.id AS id, SUM(${BUDGET_SIGNED_AMOUNT}) AS signed FROM entries e ${BUDGET_COUNT_JOINS}
    WHERE ${where.sql} GROUP BY e.id ORDER BY e.id`,
    [...where.params],
  );
  return rows.map((row) => [row.id, row.signed]);
}

function domainSigned(
  entries: readonly Entry[],
  budget: Budget,
  policy: BudgetPolicy,
): [string, number][] {
  const kind = kindOf(CATEGORIES);
  return counted(entries, budget, policy).map((e) => [
    e.id,
    budgetAmount(budget, e, kind(e), policy),
  ]);
}

describe('budgetCountWhere and budgetCounts agree (stories 38 to 47)', () => {
  it.each(BUDGETS)('%s: same Entries for realized and scheduled', async (_name, budget) => {
    const entries = allRows();
    client = await openFixtureLedger(entries);
    for (const policy of ['realized', 'scheduled'] as const) {
      expect(await sqlIds(budget, policy)).toEqual(domainIds(entries, budget, policy));
      expect(await sqlSigned(budget, policy)).toEqual(domainSigned(entries, budget, policy));
    }
  });

  it('is not vacuous: the plain expense Budget counts the Posted expenses and Refunds of the period', async () => {
    client = await openFixtureLedger(fixtures());
    const ids = await sqlIds(named({}), 'realized');
    expect(ids).toEqual(
      [
        'dining',
        'fast-food',
        'first-day',
        'last-day',
        'no-category-out',
        'plain',
        'refund',
        'unknown-category',
        'excluded-elsewhere',
        'loan-pay-cat',
        'manual-here',
        'manual-elsewhere',
        'other-account',
      ].sort(),
    );
    const signed = new Map(await sqlSigned(named({}), 'realized'));
    expect(signed.get('refund')).toBeLessThan(0);
    expect(signed.get('plain')).toBeGreaterThan(0);
    expect(await sqlIds(named({}), 'scheduled')).toEqual(
      ['scheduled', 'scheduled-dining', 'manual-scheduled'].sort(),
    );
  });
});

/** "Budget: X" on the Entries page: every Entry `budgetCounts` counts in the whole span, Posted or Scheduled. */
async function spanIds(budget: Budget): Promise<string[]> {
  const where = budgetSpanCountWhere(budget);
  const rows = await client.query<{ id: string }>(
    `SELECT e.id AS id FROM entries e WHERE ${where.sql} ORDER BY e.id`,
    [...where.params],
  );
  return rows.map((row) => row.id);
}

function spanDomainIds(entries: readonly Entry[], budget: Budget): string[] {
  const kind = kindOf(CATEGORIES);
  const to = budget.endDate ?? LAST_CIVIL_DATE;
  return entries
    .filter((e) => e.occurredOn >= budget.startDate && e.occurredOn <= to)
    .filter(
      (e) =>
        budgetCounts(budget, e, kind(e), 'realized') ||
        budgetCounts(budget, e, kind(e), 'scheduled'),
    )
    .map((e) => e.id as string)
    .sort();
}

describe('a loan payment with a Category always counts (story 115)', () => {
  const idsOf = async (budget: Budget) => {
    client = await openFixtureLedger(fixtures());
    return (await sqlIds(budget, 'realized')).filter((i) => i.startsWith('loan'));
  };
  it('counts without the opt-in; Principal, Forgiveness and a payment with no Category do not', async () => {
    expect(await idsOf(named({}))).toEqual(['loan-pay-cat']);
  });
  it('counts them all with the opt-in', async () => {
    expect(await idsOf(named({ countLoanEntries: true }))).toEqual(
      ['loan', 'loan-forgive', 'loan-pay-cat', 'loan-pay-none', 'loan-principal'].sort(),
    );
  });
});

describe('a waiting Balance Correction never counts, the opt-in on (#714)', () => {
  it('is out of Scheduled and of the whole span; the paid one stays in both', async () => {
    client = await openFixtureLedger(fixtures());
    const on = named({ countBalanceCorrections: true });
    expect(await sqlIds(on, 'scheduled')).not.toContain('correction-waiting');
    expect(await sqlIds(on, 'realized')).toContain('correction');
    const span = await spanIds(on);
    expect(span).toContain('correction');
    expect(span).not.toContain('correction-waiting');
  });
});

describe('the whole-span form and budgetCounts agree (story 92)', () => {
  const spans: [string, Partial<Budget>][] = [
    ['open ended', { startDate: '2026-01-01' as Budget['startDate'] }],
    ['one December', { startDate: PERIOD.from, endDate: PERIOD.to }],
    ['starting mid-month', { startDate: '2026-12-05' as Budget['startDate'], endDate: null }],
    [
      'ending mid-month',
      {
        startDate: '2026-01-01' as Budget['startDate'],
        endDate: '2026-12-09' as Budget['startDate'],
      },
    ],
  ];
  it.each(
    BUDGETS.flatMap(([name, budget]) =>
      spans.map(([span, over]) => [`${name}, ${span}`, { ...budget, ...over }] as const),
    ),
  )('%s', async (_name, budget) => {
    const entries = allRows();
    client = await openFixtureLedger(entries);
    expect(await spanIds(budget)).toEqual(spanDomainIds(entries, budget));
  });

  it('is not vacuous: the span form counts Posted and Scheduled Entries across months', async () => {
    client = await openFixtureLedger(fixtures());
    const ids = await spanIds(named({ startDate: '2026-01-01' as Budget['startDate'] }));
    expect(ids).toEqual(expect.arrayContaining(['plain', 'day-before', 'day-after', 'scheduled']));
    expect(ids).not.toContain('skipped');
    expect(ids).not.toContain('tg-out');
    const december = await spanIds(named({ startDate: PERIOD.from, endDate: PERIOD.to }));
    expect(december).not.toContain('day-before');
    expect(december).not.toContain('day-after');
  });
});

const SLICES: [string, BreakdownSlice][] = [
  ['a main Category', { category: id('cat-dining'), sub: 'all' }],
  ['a Subcategory', { category: id('cat-dining'), sub: id('cat-fast') }],
  ['Uncategorised', { category: null, sub: 'all' }],
  ['a Category with no Entries', { category: id('cat-groceries'), sub: 'all' }],
];

describe('the chart reads and budgetCounts agree (stories 97, 99, 105)', () => {
  it.each(BUDGETS)(
    '%s: category rows and day rows each sum to the realized total',
    async (_n, budget) => {
      client = await openFixtureLedger(allRows());
      const { realized } = await budgetTotals(client, budget, PERIOD);
      const categories = await budgetCategoryTotals(client, budget, PERIOD);
      const days = await budgetDayTotals(client, budget, PERIOD, null);
      const sum = (rows: readonly { total: unknown }[]) =>
        rows.reduce((acc, r) => acc + (r.total as number), 0);
      expect(sum(categories)).toBe(realized);
      expect(sum(days)).toBe(realized);
      // A payment with both parts counted is in two Category rows, and once on its day.
      const inRows = counted(allRows().flatMap(parts), budget, 'realized').length;
      expect(categories.reduce((n, r) => n + r.entries, 0)).toBe(inRows);
      expect(days.reduce((n, r) => n + r.entries, 0)).toBe(
        domainIds(allRows(), budget, 'realized').length,
      );
    },
  );

  it.each(BUDGETS.flatMap(([bn, b]) => SLICES.map(([sn, sl]) => [`${bn}, ${sn}`, b, sl] as const)))(
    '%s: a slice is the counted Entries of that Category',
    async (_n, budget, slice) => {
      const entries = allRows();
      client = await openFixtureLedger(entries);
      const expected = counted(entries.flatMap(parts), budget, 'realized')
        .filter(
          (e) =>
            e.categoryId === slice.category &&
            (slice.sub === 'all' || e.subcategoryId === slice.sub),
        )
        .map((e) => e.id as string)
        .sort();
      const page = await listCountedPage(client, budget, PERIOD, null, slice);
      expect(page.entries.map((e) => e.id as string).sort()).toEqual(expected);
      const days = await budgetDayTotals(client, budget, PERIOD, slice);
      expect(days.reduce((n, d) => n + d.entries, 0)).toBe(expected.length);
    },
  );

  it('is not vacuous: a slice picks some, not all, of the counted Entries', async () => {
    client = await openFixtureLedger(fixtures());
    const all = await listCountedPage(client, named({}), PERIOD, null);
    const dining = await listCountedPage(client, named({}), PERIOD, null, SLICES[0]?.[1] ?? null);
    expect(dining.entries.map((e) => e.id as string).sort()).toEqual(['dining', 'fast-food']);
    expect(all.entries.length).toBeGreaterThan(dining.entries.length);
  });
});
