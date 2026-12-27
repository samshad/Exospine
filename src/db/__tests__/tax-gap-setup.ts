import {
  ALL_BOOKS_SCOPE,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyTotals,
  DEFAULT_ACCOUNT_ID,
  EMPTY_FILTER,
  type Entry,
  filteredTotals,
  type MinorUnits,
  parseTaxRate,
  preTaxTotals,
  type TaxPeriodFigures,
  taxPeriodTotals,
  type TotalAmount,
} from '@/domain';

import type { DbClient, Statement } from '../client/db-client';
import { taxReportNarrowing } from '../hooks/tax-report-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { getAccountBalanceOn } from '../repositories/account-stats-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { planSaveTaxSettlement } from '../repositories/tax-settlement-repository';
import { filteredBreakdownGroups, filteredTotalGroups } from '../repositories/filtered-totals';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { bookSeed, categorySeed, testBook, testCategory } from '../testing/catalog-fixtures';
import { made, openLedger } from './overview-fixture';

/** One Business Book, its Income and Expense Categories, and the days of two quarters of 2026. */
export const STUDIO = 'studio' as BookId;
export const SALES = 'cat-sales' as CategoryId;
export const COSTS = 'cat-costs' as CategoryId;
export const Q1 = { from: '2026-01-01' as CivilDate, to: '2026-03-31' as CivilDate };
export const Q2 = { from: '2026-04-01' as CivilDate, to: '2026-06-30' as CivilDate };
const YEAR_END = '2026-12-31' as CivilDate;

/** A Posted business Entry on the Cash Account; `tax` in cents, none when 0. */
export function business(
  id: string,
  date: string,
  side: 'income' | 'expense',
  cents: number,
  tax = 0,
): Entry {
  const rate = parseTaxRate('15');
  if (!rate.ok) throw new Error('bad rate');
  return made(id, date, {
    bookId: STUDIO,
    categoryId: side === 'income' ? SALES : COSTS,
    direction: side === 'income' ? 'inflow' : 'outflow',
    amount: cents as MinorUnits,
    ...(tax === 0 ? {} : { taxRate: rate.value, taxAmount: tax as MinorUnits }),
  });
}

/** A payment to the tax office (money out), or a refund from it (money in), of the Business Book. */
export function taxOffice(date: string, direction: 'outflow' | 'inflow', cents: number): Entry {
  return made('tax-office', date, {
    bookId: STUDIO,
    kind: 'tax-settlement',
    categoryId: null,
    direction,
    amount: cents as MinorUnits,
  });
}

/**
 * A migrated ledger with the Book, the Categories, `entries` and any other writes. A tax payment or
 * refund goes in last, through the write the app saves it with.
 */
export async function openStudio(
  entries: readonly Entry[],
  more: readonly Statement[] = [],
): Promise<DbClient> {
  const isTax = (entry: Entry) => entry.kind === 'tax-settlement';
  const client = await openLedger(entries.filter((entry) => !isTax(entry)));
  await client.transaction([
    accountStatement(testAccount({ id: DEFAULT_ACCOUNT_ID, name: 'Cash' })),
    ...categorySeed([
      testCategory({ id: SALES, name: 'Sales', kind: 'income' }),
      testCategory({ id: COSTS, name: 'Costs', kind: 'expense' }),
    ]),
    ...bookSeed([testBook({ id: STUDIO, name: 'Studio' })]),
    ...more,
  ]);
  for (const entry of entries.filter(isTax)) {
    await client.transaction([await planSaveTaxSettlement(client, entry, true)]);
  }
  return client;
}

/** The Tax Report's figures of the Business Books for the days given; undefined with no Entry. */
export async function returnFigures(
  client: DbClient,
  days: { readonly from: CivilDate; readonly to: CivilDate },
): Promise<TaxPeriodFigures | undefined> {
  const [books, categories] = [await listBooks(client), await listCategories(client)];
  const ctx = await sqlContext(
    client,
    ALL_BOOKS_SCOPE,
    taxReportNarrowing('business', books, 'counted'),
  );
  const groups = await filteredBreakdownGroups(client, { ...EMPTY_FILTER, ...days }, ctx);
  return taxPeriodTotals(groups, 'business', books, categories)[0]?.figures;
}

/** Income, Expense and Net over the whole ledger, in full and before tax. */
export async function ledgerTotals(
  client: DbClient,
): Promise<{ full: CurrencyTotals | undefined; preTax: CurrencyTotals | undefined }> {
  const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
  const groups = await filteredTotalGroups(client, EMPTY_FILTER, ctx);
  return { full: filteredTotals(groups)[0], preTax: preTaxTotals(groups)[0] };
}

/** The Cash Account's balance at the end of 2026. */
export const cashBalance = (client: DbClient): Promise<TotalAmount> =>
  getAccountBalanceOn(client, DEFAULT_ACCOUNT_ID, YEAR_END);
