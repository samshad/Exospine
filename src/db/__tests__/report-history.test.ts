// @vitest-environment node
import {
  type AccountId,
  accountYearMonths,
  ALL_BOOKS_SCOPE,
  type Category,
  type CategoryId,
  categoryBreakdown,
  categoryMonthSums,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  filteredTotals,
  type MinorUnits,
  MAX_MINOR_UNITS,
  rankMonth,
  TOO_LARGE,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { type FilterSqlContext, scopeOnlyContext } from '../repositories/entry-filter-sql';
import {
  getAccountBalanceOn,
  getAccountFirstCount,
} from '../repositories/account-stats-repository';
import {
  filteredCategoryMonthGroups,
  filteredMonthTotalGroups,
  filteredTotalGroups,
  firstPostedOn,
} from '../repositories/filtered-totals';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { BIZ, made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const cad = 'CAD' as CurrencyCode;
const day = (text: string) => text as CivilDate;
const amount = (n: number) => n as MinorUnits;
const CHEQUING = 'acc-chq' as AccountId;
const ctx = (scope = ALL_BOOKS_SCOPE): FilterSqlContext => scopeOnlyContext(scope);
const filter = (over: Partial<EntryFilter>): EntryFilter => ({ ...EMPTY_FILTER, ...over });

const GROCERIES = testCategory({ id: 'cat-groceries' as CategoryId, name: 'Groceries' });
const MILK = testCategory({
  id: 'cat-milk' as CategoryId,
  name: 'Milk',
  parentId: GROCERIES.id,
});
const RENT = testCategory({ id: 'cat-rent' as CategoryId, name: 'Rent', sortOrder: 1 });
const SALARY = testCategory({ id: 'cat-salary' as CategoryId, name: 'Salary', kind: 'income' });
const CATEGORIES: Category[] = [GROCERIES, MILK, RENT, SALARY];

async function open(entries: readonly Entry[]): Promise<void> {
  client = await openLedger(entries);
  await client.transaction([
    ...categorySeed([MILK, RENT, SALARY]),
    accountStatement(testAccount({ id: CHEQUING })),
  ]);
}

describe('Account Year reads', () => {
  it('every closing equals getAccountBalanceOn at month end (stories 27, 36)', async () => {
    await open([
      made('old', '2025-11-20', { amount: amount(5000), direction: 'inflow', categoryId: null }),
      made('a', '2026-01-10', { amount: amount(1200) }),
      made('fix', '2026-02-03', {
        kind: 'balance-correction',
        categoryId: null,
        amount: amount(900),
        direction: 'inflow',
      }),
      ...transferHalves('t1', '2026-02-14', { amount: amount(700), accountId: CHEQUING }).map(
        (half) =>
          half.direction === 'outflow' ? { ...half, accountId: DEFAULT_ACCOUNT_ID } : half,
      ),
      made('biz', '2026-03-09', { amount: amount(300), bookId: BIZ }),
      made('late', '2026-03-31', { amount: amount(110) }),
      made('later', '2026-04-01', { amount: amount(80), direction: 'inflow' }),
      made('waiting', '2026-04-05', { status: 'scheduled', amount: amount(9999) }),
    ]);
    for (const id of [DEFAULT_ACCOUNT_ID, CHEQUING]) {
      const groups = await filteredMonthTotalGroups(
        client,
        filter({ accountIds: [id], to: day('2026-12-31') }),
        ctx(),
      );
      const today = day('2027-01-15');
      const count = await getAccountFirstCount(client, id, today);
      const months = accountYearMonths({ year: 2026, today, groups, count });
      expect(months).toHaveLength(12);
      for (const row of months) {
        const [year, month] = row.month.split('-').map(Number);
        const end = new Date(Date.UTC(year ?? 0, month ?? 1, 0)).toISOString().slice(0, 10);
        // Before its first count an Account's closing also holds what that count found.
        const found = count !== null && count.on > end ? Number(count.amount) : 0;
        const balance = Number(await getAccountBalanceOn(client, id, day(end)));
        expect(row.closing).toBe(balance + found);
      }
    }
  });

  it('the month split sums to the unsplit totals', async () => {
    await open([
      made('a', '2026-01-10', { amount: amount(1200) }),
      made('b', '2026-02-11', { amount: amount(300), direction: 'inflow' }),
      made('c', '2026-02-12', { amount: amount(50), categoryId: RENT.id }),
      made('d', '2026-03-01', { amount: amount(700), categoryId: SALARY.id, direction: 'inflow' }),
    ]);
    const f = filter({ to: day('2026-12-31') });
    const byMonth = await filteredMonthTotalGroups(client, f, ctx());
    expect(new Set(byMonth.map((g) => g.month))).toEqual(
      new Set([day('2026-01-01'), day('2026-02-01'), day('2026-03-01')]),
    );
    expect(filteredTotals(byMonth)).toEqual(
      filteredTotals(await filteredTotalGroups(client, f, ctx())),
    );
  });

  it('a too-large sum comes back too large', async () => {
    await open([
      made('a', '2026-03-03', { amount: MAX_MINOR_UNITS as MinorUnits }),
      made('b', '2026-03-04', { amount: MAX_MINOR_UNITS as MinorUnits }),
    ]);
    const groups = await filteredMonthTotalGroups(client, filter({}), ctx());
    expect(groups).toMatchObject([{ month: '2026-03-01', amount: TOO_LARGE }]);
  });
});

describe('Category report reads', () => {
  const rows = (): Entry[] => [
    made('g1', '2026-03-03', { amount: amount(1250) }),
    made('g2', '2026-03-05', { amount: amount(450), subcategoryId: MILK.id }),
    made('g3', '2026-03-06', { amount: amount(300), direction: 'inflow' }),
    made('m1', '2026-03-07', { amount: amount(120), categoryId: MILK.id }),
    made('r1', '2026-03-08', { amount: amount(900), categoryId: RENT.id }),
    made('r2', '2026-02-08', { amount: amount(900), categoryId: RENT.id }),
    made('s1', '2026-03-09', { amount: amount(5000), categoryId: SALARY.id, direction: 'inflow' }),
    made('fix', '2026-03-10', { kind: 'balance-correction', categoryId: null, amount: amount(77) }),
    made('pay', '2026-03-11', {
      kind: 'loan-payment',
      loanId: 'l1',
      accountId: null,
      amount: amount(400),
      categoryId: RENT.id,
    }),
    made('eur', '2026-03-12', { amount: amount(60), currency: 'EUR' as CurrencyCode }),
    ...transferHalves('t1', '2026-03-13', { amount: amount(222) }),
  ];

  it('month and Category sums equal categoryBreakdown on the same rows, with Subcategory parts', async () => {
    const entries = rows();
    await open(entries);
    const groups = await filteredCategoryMonthGroups(
      client,
      filter({ side: 'expense', from: day('2025-12-01'), to: day('2026-03-31') }),
      ctx(),
    );
    const months = categoryMonthSums(groups, CATEGORIES, 'expense', cad);
    const march = day('2026-03-01');
    const posted = entries.filter((e) => e.currency === cad && e.occurredOn.startsWith('2026-03'));
    const expected = categoryBreakdown(posted, CATEGORIES, 'expense').map((r) => [
      r.category.id,
      r.amount,
    ]);
    // The loan payment (no Account) counts in its Category: Rent 900 + 400.
    expect(expected).toContainEqual([RENT.id, 1300]);
    expect(rankMonth(months, march).map((r) => [r.category.id, r.amount])).toEqual(expected);
    const groceries = months.get(march)?.get(GROCERIES);
    expect(groceries?.total).toBe(1250 + 450 + 120 - 300);
    expect(
      [...(groceries?.parts.values() ?? [])].reduce<number>((sum, p) => sum + Number(p), 0),
    ).toBe(groceries?.total);
    expect(groceries?.parts.get(MILK)).toBe(450 + 120);
    expect(groceries?.parts.get(GROCERIES)).toBe(1250 - 300);
  });

  it('carries the Subcategory column and the Entry count', async () => {
    await open(rows());
    const groups = await filteredCategoryMonthGroups(
      client,
      filter({ side: 'expense', from: day('2026-03-01'), to: day('2026-03-31') }),
      ctx(),
    );
    const sub = groups.find((g) => g.subcategoryId === MILK.id);
    expect(sub).toMatchObject({ categoryId: GROCERIES.id, count: 1, amount: 450, currency: cad });
    const rent = groups.filter((g) => g.categoryId === RENT.id);
    expect(rent.map((g) => [g.kind, g.count])).toEqual(
      expect.arrayContaining([
        ['standard', 1],
        ['loan-payment', 1],
      ]),
    );
    expect(groups.every((g) => g.month === '2026-03-01')).toBe(true);
  });

  it('follows the Book scope', async () => {
    await open([
      made('h', '2026-03-03', { amount: amount(100) }),
      made('b', '2026-03-04', { amount: amount(40), bookId: BIZ }),
    ]);
    const f = filter({ side: 'expense' });
    const biz = await filteredCategoryMonthGroups(client, f, ctx({ kind: 'one', bookId: BIZ }));
    expect(biz.map((g) => g.amount)).toEqual([40]);
  });
});

describe('firstPostedOn', () => {
  const entries = (): Entry[] => [
    made('sched', '2026-01-01', { status: 'scheduled', amount: amount(100) }),
    made('loan', '2026-01-02', { kind: 'loan-payment', loanId: 'l1', amount: amount(100) }),
    ...transferHalves('t1', '2026-01-03', { amount: amount(100) }),
    made('eur', '2026-01-04', { currency: 'EUR' as CurrencyCode }),
    made('inc', '2026-01-05', { categoryId: SALARY.id, direction: 'inflow' }),
    // A bill paid on 10 Jan: it was scheduled, and is still a Standard Entry.
    made('x1', '2026-01-10', { scheduleKind: 'repeating' }),
    made('x2', '2026-02-10', {}),
    made('biz', '2026-02-01', { bookId: BIZ }),
  ];
  const first = (over: Partial<EntryFilter>, scope = ALL_BOOKS_SCOPE) =>
    firstPostedOn(client, filter({ side: 'expense', currencies: [cad], ...over }), ctx(scope));

  it('is the first Posted Standard Entry of the kind and currency, ignoring waiting, loan and Transfer rows', async () => {
    await open(entries());
    expect(await first({})).toBe('2026-01-10');
    expect(await first({ side: 'income' })).toBe('2026-01-05');
    expect(await first({ currencies: ['EUR' as CurrencyCode] })).toBe('2026-01-04');
  });

  it('follows the Book scope and the upper bound, and is null for none', async () => {
    await open(entries());
    expect(await first({}, { kind: 'one', bookId: BIZ })).toBe('2026-02-01');
    expect(await first({ to: day('2026-01-09') })).toBeNull();
  });
});
