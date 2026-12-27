// @vitest-environment node
import {
  ALL_BOOKS_SCOPE,
  type CategoryId,
  currencyInfoFor,
  DEFAULT_MARKS,
  EMPTY_REPORT_FILTER,
  type Entry,
  type EntryId,
  type Period,
  type ReportFilter,
  reportEntryMatches,
  toEntryFilter,
} from '@/domain';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';

import type { DbClient } from '../client/db-client';
import { sqlContext } from '../hooks/use-filtered-entries';
import { listAccounts } from '../repositories/accounts-repository';
import { listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import { getEntry } from '../repositories/entries-repository';
import { listFilteredKeys } from '../repositories/filtered-entries';
import { reportNarrowing } from '../repositories/report-narrowing-sql';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { financedLoan, forceTax, START, startStatements } from './financed-tax-setup';
import { business, COSTS, openStudio, SALES, STUDIO } from './tax-gap-setup';

const PART = 'cat-costs-part' as CategoryId;
const ID = 'loan-gear-start' as EntryId;
const PERIOD: Period = {
  kind: 'month',
  from: START,
  to: '2026-01-31' as never,
};

let client: DbClient;

beforeEach(async () => {
  client = await openStudio(
    [business('buy', '2026-01-12', 'expense', 11300, 1300)],
    categorySeed([testCategory({ id: PART, name: 'Parts', parentId: COSTS })]),
  );
  await client.transaction([
    ...startStatements(financedLoan({ countedCategoryId: PART })),
    forceTax(ID, 15000),
  ]);
});

afterEach(async () => {
  await client.close();
});

const CHOICES: Partial<ReportFilter>[] = [
  {},
  { side: 'expense' },
  { side: 'income' },
  { categoryIds: [COSTS] },
  { categoryIds: [SALES] },
  { categoryIds: [COSTS], notTheseCategories: true },
  { categoryIds: [COSTS], subcategoryIds: [PART] },
  { categoryIds: [COSTS], noSubcategory: true },
  { tax: { kind: 'with' } },
  { tax: { kind: 'without' } },
  { tax: { kind: 'rate', rateText: '15' } },
  { tax: { kind: 'rate', rateText: '13' } },
  { books: [STUDIO] as never },
  { search: 'Parts' },
  { minAmount: '2000' },
];

describe('the reference rule and the SQL on a financed start (#710)', () => {
  it.each(CHOICES)('match the same Entries for %o', async (choice) => {
    const f: ReportFilter = { ...EMPTY_REPORT_FILTER, ...choice };
    const [accounts, categories, books] = await Promise.all([
      listAccounts(client),
      listCategories(client),
      listBooks(client),
    ]);
    const stored = await Promise.all([ID, 'buy' as EntryId].map((id) => getEntry(client, id)));
    const ctx = {
      period: PERIOD,
      accounts: new Map(accounts.map((a) => [a.id, a])),
      categories: new Map(categories.map((c) => [c.id, c])),
      books,
      marks: DEFAULT_MARKS,
      info: currencyInfoFor,
      financedStarts: new Map([[ID, PART]]),
    };
    const expected = stored
      .filter((e): e is Entry => e !== null && reportEntryMatches(e, f, ctx))
      .map((e) => e.id as string);

    const narrowing = reportNarrowing(f, books, DEFAULT_MARKS);
    const sql = await sqlContext(client, ALL_BOOKS_SCOPE, narrowing);
    const found = await listFilteredKeys(client, toEntryFilter(f, PERIOD), sql);

    expect(found.map((match) => match.id).sort()).toEqual(expected.sort());
  });
});
