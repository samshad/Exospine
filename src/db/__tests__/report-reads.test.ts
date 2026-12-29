// @vitest-environment node
import {
  type AccountId,
  type Category,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  countableEntries,
  currencyInfoFor,
  EMPTY_FILTER,
  type Entry,
  type EntryFilter,
  filteredTotals,
  incomeExpenseTotals,
  type MinorUnits,
  MAX_MINOR_UNITS,
  REPORT_POLICY,
  TOO_LARGE,
  type WaitingRange,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import type { FilterSqlContext } from '../repositories/entry-filter-sql';
import { listFilteredKeys, listUsedInRange } from '../repositories/filtered-entries';
import { filteredTotalGroups } from '../repositories/filtered-totals';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { made, openLedger, transferHalves } from './overview-fixture';

let client: DbClient;
afterEach(async () => {
  await client.close();
});

const CTX: FilterSqlContext = {
  scope: { kind: 'all' },
  budgets: [],
  info: currencyInfoFor,
  currencies: ['CAD' as CurrencyCode],
};
const cad = 'CAD' as CurrencyCode;
const SALARY = testCategory({ id: 'cat-salary' as CategoryId, name: 'Salary', kind: 'income' });
const OLD = testCategory({
  id: 'cat-old' as CategoryId,
  name: 'Old',
  kind: 'expense',
  isArchived: true,
});
const CLOSED = testAccount({ id: 'acc-closed' as AccountId, name: 'Old card', isClosed: true });
const GROCERIES = {
  id: 'cat-groceries' as CategoryId,
  name: 'Groceries',
  kind: 'expense',
} as Category;
const day = (text: string) => text as CivilDate;
const amount = (n: number) => n as MinorUnits;
const MARCH: EntryFilter = { ...EMPTY_FILTER, from: day('2026-03-01'), to: day('2026-03-31') };

const waiting = (id: string, over: Partial<Entry>) =>
  made(id, '2026-03-02', {
    status: 'scheduled',
    scheduleKind: 'upcoming',
    amount: amount(1000),
    ...over,
  });

async function open(entries: readonly Entry[]): Promise<void> {
  client = await openLedger(entries);
  await client.transaction([...categorySeed([SALARY, OLD]), accountStatement(CLOSED)]);
}

async function waitingTotals(range: WaitingRange, filter: EntryFilter = EMPTY_FILTER) {
  return filteredTotals(await filteredTotalGroups(client, filter, CTX, { waitingDue: range }));
}

describe('Summary reads', () => {
  it('Realized totals equal incomeExpenseTotals on the same rows (rule 1)', async () => {
    const rows = [
      made('a', '2026-03-03', { amount: amount(2500) }),
      made('b', '2026-03-04', { amount: amount(700), categoryId: SALARY.id, direction: 'inflow' }),
      made('c', '2026-03-05', { amount: amount(300), direction: 'inflow' }),
      made('d', '2026-03-06', {
        amount: amount(900),
        kind: 'transfer',
        categoryId: null,
        transferGroup: 'g',
      }),
      waiting('w', { occurredOn: day('2026-03-07') }),
    ];
    await open(rows);
    const [totals] = filteredTotals(await filteredTotalGroups(client, MARCH, CTX));
    const posted = rows.filter((row) => row.status === 'posted');
    const expected = incomeExpenseTotals(
      countableEntries(posted, [GROCERIES, SALARY]),
      REPORT_POLICY.summary,
    ).get(cad);
    expect(totals).toMatchObject({
      currency: cad,
      income: expected?.income,
      expense: expected?.expense,
    });
    expect(totals?.expense).toBe(2200);
  });

  it('waiting reads bound rows by Due date: dated 2 Mar, due 20 Mar, today 10 Mar is Due later', async () => {
    await open([waiting('bill', { dueOn: day('2026-03-20') })]);
    const overdue = { from: null, to: day('2026-03-09') };
    const dueLater = { from: day('2026-03-10'), to: null };
    expect(await waitingTotals(overdue)).toEqual([]);
    expect(await waitingTotals(dueLater)).toMatchObject([{ currency: cad, expense: 1000 }]);
  });

  it('waiting rows without a Due date fall back to the date they happen', async () => {
    await open([waiting('late', {})]);
    const overdue = { from: null, to: day('2026-03-09') };
    expect(await waitingTotals(overdue)).toMatchObject([{ expense: 1000 }]);
  });

  it('waiting reads net a Refund, and leave out Skipped, loan rows and Transfers', async () => {
    await open([
      waiting('out', { dueOn: day('2026-03-20'), amount: amount(1000) }),
      waiting('refund', { dueOn: day('2026-03-21'), amount: amount(300), direction: 'inflow' }),
      waiting('skipped', { dueOn: day('2026-03-22'), status: 'skipped' }),
      // A waiting Installment and both halves of a scheduled Transfer.
      waiting('loan', {
        dueOn: day('2026-03-23'),
        kind: 'loan-payment',
        loanId: 'l1',
        scheduleKind: 'repeating',
      }),
      ...transferHalves('move', '2026-03-24', {
        status: 'scheduled',
        scheduleKind: 'upcoming',
        dueOn: day('2026-03-24'),
      }),
      made('posted', '2026-03-25', { dueOn: day('2026-03-25') }),
    ]);
    const all = { from: null, to: null };
    expect(await waitingTotals(all)).toMatchObject([{ income: 0, expense: 700, net: -700 }]);
  });

  it('chips narrow Realized and both waiting reads alike', async () => {
    await open([
      made('a', '2026-03-03', { amount: amount(100) }),
      made('b', '2026-03-03', { amount: amount(200), accountId: CLOSED.id }),
      waiting('w1', { dueOn: day('2026-03-20'), amount: amount(10) }),
      waiting('w2', { dueOn: day('2026-03-20'), amount: amount(20), accountId: CLOSED.id }),
    ]);
    const narrowed = { ...MARCH, accountIds: [CLOSED.id] };
    const realized = filteredTotals(await filteredTotalGroups(client, narrowed, CTX));
    expect(realized).toMatchObject([{ expense: 200 }]);
    const range = { from: day('2026-03-10'), to: null };
    const later = await waitingTotals(range, { ...EMPTY_FILTER, accountIds: [CLOSED.id] });
    expect(later).toMatchObject([{ expense: 20 }]);
    const overdue = { from: null, to: day('2026-03-25') };
    const late = await waitingTotals(overdue, { ...EMPTY_FILTER, accountIds: [CLOSED.id] });
    expect(late).toMatchObject([{ expense: 20 }]);
  });

  it('a Category chip narrows Realized and waiting reads alike', async () => {
    await open([
      made('a', '2026-03-03', { amount: amount(100) }),
      made('b', '2026-03-03', { amount: amount(200), categoryId: OLD.id }),
      waiting('w1', { dueOn: day('2026-03-20'), amount: amount(10) }),
      waiting('w2', { dueOn: day('2026-03-20'), amount: amount(20), categoryId: OLD.id }),
    ]);
    const narrowed = { ...MARCH, categoryIds: [OLD.id] };
    expect(filteredTotals(await filteredTotalGroups(client, narrowed, CTX))).toMatchObject([
      { expense: 200 },
    ]);
    const range = { from: null, to: null };
    const chip = await waitingTotals(range, { ...EMPTY_FILTER, categoryIds: [OLD.id] });
    expect(chip).toMatchObject([{ expense: 20 }]);
  });

  it('the count equals the filtered Entries, Posted only', async () => {
    await open([
      made('a', '2026-03-03'),
      made('b', '2026-03-04'),
      made('out', '2026-04-04'),
      waiting('w', { dueOn: day('2026-03-20') }),
    ]);
    expect(await listFilteredKeys(client, MARCH, CTX)).toHaveLength(2);
  });

  it('a too-large sum reads as too large', async () => {
    await open([
      made('a', '2026-03-03', { amount: MAX_MINOR_UNITS as MinorUnits }),
      made('b', '2026-03-04', { amount: MAX_MINOR_UNITS as MinorUnits }),
    ]);
    const [totals] = filteredTotals(await filteredTotalGroups(client, MARCH, CTX));
    expect(totals?.expense).toBe(TOO_LARGE);
  });

  it('a No-account Loan payment with a counted Category lands in Expense', async () => {
    await open([
      made('pay', '2026-03-03', {
        kind: 'loan-payment',
        loanId: 'l1',
        accountId: null,
        amount: amount(400),
      }),
    ]);
    const totals = filteredTotals(await filteredTotalGroups(client, MARCH, CTX));
    expect(totals).toMatchObject([{ expense: 400 }]);
  });

  it('each group carries its tax: 0 when nothing is taxed, the sum of the tax amounts otherwise', async () => {
    await open([made('plain', '2026-03-03', { amount: amount(500) })]);
    expect(await filteredTotalGroups(client, MARCH, CTX)).toMatchObject([{ tax: 0 }]);
    await client.transaction([
      { sql: `UPDATE entries SET tax_amount = 45 WHERE id = 'plain'`, params: [] },
    ]);
    expect(await filteredTotalGroups(client, MARCH, CTX)).toMatchObject([{ tax: 45 }]);
  });
});

describe('listUsedInRange', () => {
  it('lists a closed Account and an archived Category used in the range, Posted only', async () => {
    await open([
      made('a', '2026-03-03', { accountId: CLOSED.id, categoryId: OLD.id }),
      made('b', '2026-04-03', { categoryId: SALARY.id }),
      waiting('w', { categoryId: SALARY.id, accountId: CLOSED.id, occurredOn: day('2026-03-05') }),
    ]);
    const used = await listUsedInRange(client, MARCH, CTX);
    expect(used.accountIds).toEqual([CLOSED.id]);
    expect(used.categoryIds).toEqual([OLD.id]);
  });
});
