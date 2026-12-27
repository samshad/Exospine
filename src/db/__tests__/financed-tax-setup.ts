import {
  type BookScope,
  ALL_BOOKS_SCOPE,
  type CivilDate,
  type CurrencyCode,
  EMPTY_FILTER,
  type EntryId,
  type Loan,
  type LoanId,
  type MinorUnits,
  parseTaxRate,
  type TaxPeriodBlock,
  taxPeriodTotals,
} from '@/domain';

import type { DbClient, Statement } from '../client/db-client';
import { taxReportNarrowing } from '../hooks/tax-report-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { filteredBreakdownGroups, filteredTotalGroups } from '../repositories/filtered-totals';
import { createLoanStatements } from '../repositories/loan-writes-repository';
import { testLoan } from '../testing/loan-fixture';
import { COSTS, STUDIO } from './tax-gap-setup';

export const START = '2026-01-10' as CivilDate;

/** A Borrowed, No-account business Loan of 1,150.00; override any field. */
export function financedLoan(overrides: Partial<Loan> = {}): Loan {
  return testLoan({
    id: 'loan-gear' as LoanId,
    name: 'Equipment',
    direction: 'borrowed',
    principal: 115000 as MinorUnits,
    bookId: STUDIO,
    countedCategoryId: COSTS,
    ...overrides,
  });
}

/** The app's own create of `loan`; its Principal row has the id `<loan id>-start`. */
export function startStatements(loan: Loan, on: CivilDate = START): Statement[] {
  return createLoanStatements(loan, on, () => `${loan.id}-start` as EntryId, 5000 as never);
}

/** A tax written straight into the database: the forms give none to a Loan yet. */
export function forceTax(id: string, cents: number, label = 'HST'): Statement {
  const rate = parseTaxRate('15');
  if (!rate.ok) throw new Error('bad rate');
  return {
    sql: 'UPDATE entries SET tax_amount = ?, tax_rate = ?, tax_label = ?, tax_is_manual = 1 WHERE id = ?',
    params: [cents, rate.value, label, id],
  };
}

/** The Tax Report's blocks of the Business Books for the days given. */
export async function taxReport(
  client: DbClient,
  from: string,
  to: string,
): Promise<TaxPeriodBlock[]> {
  const [books, categories] = [await listBooks(client), await listCategories(client)];
  const ctx = await sqlContext(
    client,
    ALL_BOOKS_SCOPE,
    taxReportNarrowing('business', books, 'counted'),
  );
  const filter = { ...EMPTY_FILTER, from: from as CivilDate, to: to as CivilDate };
  const groups = await filteredBreakdownGroups(client, filter, ctx);
  return taxPeriodTotals(groups, 'business', books, categories);
}

export async function blockOf(
  client: DbClient,
  from = '2026-01-01',
  to = '2026-12-31',
  currency = 'CAD',
): Promise<TaxPeriodBlock | undefined> {
  const blocks = await taxReport(client, from, to);
  return blocks.find((block) => block.currency === (currency as CurrencyCode));
}

/** A CSV file's lines as records by column name, for a file in which no field holds a comma. */
export function csvRecords(file: string): Record<string, string>[] {
  const lines = file.trim().split(/\r?\n/);
  const head = (lines[0] ?? '').replace(/^\uFEFF/, '').split(',');
  return lines
    .slice(1)
    .map((line) => Object.fromEntries(line.split(',').map((v, i) => [head[i] ?? '', v])));
}

/** The groups of "Taxed only" in Entries, over the whole ledger. */
export async function taxedOnlyGroups(client: DbClient, scope: BookScope = ALL_BOOKS_SCOPE) {
  const ctx = await sqlContext(client, scope);
  return filteredTotalGroups(client, { ...EMPTY_FILTER, taxedOnly: true }, ctx);
}
