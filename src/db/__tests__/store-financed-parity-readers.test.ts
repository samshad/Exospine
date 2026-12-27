// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  type CivilDate,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  DEFAULT_MARKS,
  EMPTY_FILTER,
  EMPTY_REPORT_FILTER,
  filteredTotals,
  type MinorUnits,
  preTaxTotals,
  reportTotals,
  signedEntryTax,
  type TotalsGroup,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { LEDGER_NARROWING } from '../hooks/ledger-narrowing';
import { taxReportNarrowing } from '../hooks/tax-report-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { listBooks } from '../repositories/books-repository';
import { budgetTotals } from '../repositories/budget-totals-repository';
import { listFilteredPage } from '../repositories/filtered-entries';
import {
  filteredBreakdownGroups,
  filteredDayTotalGroups,
  filteredMonthTotalGroups,
  filteredTotalGroups,
} from '../repositories/filtered-totals';
import { type ReportNarrowing, reportNarrowing } from '../repositories/report-narrowing-sql';
import { testBudget, budgetStatement } from '../testing/budget-fixture';
import { loanRow } from '../testing/loan-fixture';
import { entrySeed } from '../testing/seeds';
import { blockOf, financedLoan, forceTax, startStatements } from './financed-tax-setup';
import { business, COSTS, openStudio, STUDIO } from './tax-gap-setup';

const YEAR = { from: '2026-01-01' as CivilDate, to: '2026-12-31' as CivilDate };
const TAX = 15000;
/** A purchase beside the Loan: 113.00 with 13.00 tax. */
const PURCHASE = business('buy', '2026-02-02', 'expense', 11300, 1300);

let client: DbClient;
afterEach(async () => {
  await client.close();
});

async function open(payments: readonly number[], currency = 'CAD', taxed = true): Promise<void> {
  const code = currency as CurrencyCode;
  const loan = financedLoan({ currency: code });
  const rows = payments.map((amount, index) =>
    loanRow(`pay-${String(index)}`, loan.id, 'loan-payment', amount, {
      currency: code,
      accountId: DEFAULT_ACCOUNT_ID,
      bookId: STUDIO,
      categoryId: COSTS,
      direction: 'outflow',
      occurredOn: `2026-${String(index + 2).padStart(2, '0')}-10` as CivilDate,
    }),
  );
  client = await openStudio(
    [{ ...PURCHASE, currency: code }],
    [budgetStatement(testBudget({ bookId: STUDIO, currency: code }))],
  );
  await client.transaction([
    ...startStatements(loan),
    ...(taxed ? [forceTax('loan-gear-start', TAX)] : []),
    ...entrySeed(rows),
  ]);
}

async function groups(
  narrowing: ReportNarrowing | undefined,
  read: typeof filteredTotalGroups = filteredTotalGroups,
): Promise<TotalsGroup[]> {
  const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, narrowing);
  return read(client, { ...EMPTY_FILTER, ...YEAR }, ctx);
}

const paid = (payments: readonly number[]): number => payments.reduce((a, b) => a + b, 0);

const CASES: [string, number[]][] = [
  ['with a store fee', Array<number>(10).fill(12100)],
  ['paid off early', [11500, 11500, 92000]],
  ['half paid', Array<number>(5).fill(11500)],
  ['with no payment', []],
];

describe('one cost before tax and one tax paid in every reader (#710)', () => {
  it.each(CASES.flatMap(([name, rows]) => ['JPY', 'KWD'].map((c) => [name, c, rows] as const)))(
    '%s, %s',
    async (_name, currency, payments) => {
      await open(payments, currency);
      const books = await listBooks(client);
      const report = reportNarrowing(EMPTY_REPORT_FILTER, books, DEFAULT_MARKS);
      const expense = paid(payments) + 10000 - TAX;
      const block = await blockOf(client, YEAR.from, YEAR.to, currency);
      expect(block?.figures).toMatchObject({ expensesPreTax: expense, taxPaid: TAX + 1300 });

      const read = [
        await groups(report),
        await groups(report, filteredBreakdownGroups),
        await groups(report, filteredMonthTotalGroups),
        await groups(report, filteredDayTotalGroups),
        await groups(LEDGER_NARROWING),
      ];
      for (const rows of read) expect(preTaxTotals(rows)).toMatchObject([{ expense }]);
      expect(reportTotals(read[0] ?? [])).toMatchObject([{ taxPaid: TAX + 1300 }]);

      // The rows of the "Taxed" list add up to the tax paid of the report.
      const taxed = taxReportNarrowing('business', books, 'taxed');
      const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, taxed);
      const page = await listFilteredPage(client, { ...EMPTY_FILTER, ...YEAR }, ctx, null);
      const tax = page.entries.map(
        (e) => signedEntryTax(e, 'expense', e.kind === 'loan-principal') ?? 0,
      );
      expect(paid(tax)).toBe(TAX + 1300);
    },
  );
});

/** The figures in full: the Entries summary and Overview, the days, a Budget and Cash. */
async function full() {
  const budget = testBudget({ bookId: STUDIO });
  return {
    totals: filteredTotals(await groups(undefined)),
    days: filteredTotals(await groups(undefined, filteredDayTotalGroups)),
    budget: await budgetTotals(client, budget, YEAR),
    cash: await getAccountBalanceOn(client, DEFAULT_ACCOUNT_ID, YEAR.to),
  };
}

describe('totals in full with and without the tax on the start (#710)', () => {
  it('are the same', async () => {
    const payments = Array<number>(5).fill(11500);
    await open(payments, 'CAD', false);
    const before = await full();
    await client.transaction([forceTax('loan-gear-start', TAX)]);
    const after = await full();
    expect(after).toEqual(before);
    expect(after.totals).toMatchObject([{ expense: paid(payments) + 11300 }]);
    expect(after.budget.realized).toBe((paid(payments) + 11300) as MinorUnits);
  });
});
