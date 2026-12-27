import {
  ALL_BOOKS_SCOPE,
  categoryCurrencies,
  DEFAULT_MARKS,
  EMPTY_REPORT_FILTER,
  type CategoryId,
  EMPTY_FILTER,
  type EntryFilter,
  preTaxTotals,
  reportTotals,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import { sqlContext } from '../hooks/use-filtered-entries';
import { listBooks } from '../repositories/books-repository';
import {
  filteredBreakdownGroups,
  filteredCategoryMonthGroups,
  filteredTotalGroups,
} from '../repositories/filtered-totals';
import { reportNarrowing } from '../repositories/report-narrowing-sql';
import type { DbClient } from '../client/db-client';
import { financedLoan, forceTax, startStatements } from './financed-tax-setup';
import { COSTS, openStudio } from './tax-gap-setup';

let client: DbClient;

beforeEach(async () => {
  client = await openStudio([]);
  await client.transaction([
    ...startStatements(financedLoan()),
    forceTax('loan-gear-start', 15000),
  ]);
});

afterEach(async () => {
  await client.close();
});

async function reportRead(filter: Partial<EntryFilter>) {
  const narrowing = reportNarrowing(
    { books: [], tax: { kind: 'any' } } as never,
    await listBooks(client),
    { decimal: '.', group: ',' } as never,
  );
  const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, narrowing);
  return filteredTotalGroups(client, { ...EMPTY_FILTER, ...filter }, ctx);
}

describe('the financed start under a report filter', () => {
  it('is found by its Loan Category and by the Expense side', async () => {
    for (const filter of [{ categoryIds: [COSTS] }, { side: 'expense' as const }]) {
      expect(reportTotals(await reportRead(filter))).toMatchObject([{ taxPaid: 15000 }]);
    }
  });

  it('is left out by "not these Categories" and by the Income side', async () => {
    expect(await reportRead({ categoryIds: [COSTS], notTheseCategories: true })).toEqual([]);
    expect(await reportRead({ side: 'income' })).toEqual([]);
    expect(await reportRead({ categoryIds: ['cat-none' as CategoryId] })).toEqual([]);
  });

  it('is no row at all while Tax is off, so no currency shows 0.00', async () => {
    const off = reportNarrowing(EMPTY_REPORT_FILTER, await listBooks(client), DEFAULT_MARKS, false);
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE, off);
    expect(await filteredTotalGroups(client, EMPTY_FILTER, ctx)).toEqual([]);
    expect(await filteredBreakdownGroups(client, EMPTY_FILTER, ctx)).toEqual([]);
  });

  it('stays outside the Entries filter by Category', async () => {
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const filter = { ...EMPTY_FILTER, categoryIds: [COSTS] };
    expect(preTaxTotals(await filteredTotalGroups(client, filter, ctx))).toEqual([]);
  });

  it('makes no currency in the Category report, which shows amounts in full', async () => {
    const ctx = await sqlContext(client, ALL_BOOKS_SCOPE);
    const groups = await filteredCategoryMonthGroups(client, EMPTY_FILTER, ctx);
    expect(groups.length).toBeGreaterThan(0);
    expect(categoryCurrencies(groups, 'expense')).toEqual([]);
  });
});
