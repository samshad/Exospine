// @vitest-environment node
import {
  type AccountId,
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  type EntryId,
  type FiledFigures,
  type MinorUnits,
  utcMillis,
} from '@/domain';
import { afterEach, describe, expect, it } from 'vitest';

import type { Statement } from '../client/db-client';
import { accountMergeBatch as mergeAccountStatements } from './account-merge-batch';
import { mergeCategoryStatements } from '../repositories/category-merge-statements';
import { createEntryStatement } from '../repositories/entries-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import type { Database } from '../startup/start-database';
import { accountStatement, testAccount } from '../testing/account-fixture';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { categorySeed, testCategory } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { taxFilingStatement, testTaxFiling } from '../testing/tax-filing-fixture';

const NOW = utcMillis(9000);
const FIGURES: FiledFigures = [
  {
    currency: 'CAD' as CurrencyCode,
    collected: 1300 as MinorUnits,
    paid: 0 as MinorUnits,
    income: 10_000 as MinorUnits,
    expenses: 0 as MinorUnits,
  },
];
const sales = testCategory({ id: 'm-sales' as CategoryId, name: 'Sales', kind: 'income' });
const other = testCategory({ id: 'm-other' as CategoryId, name: 'Other', kind: 'income' });
const from = testAccount({ id: 'acc-from' as AccountId, name: 'From', isDefault: false });
const into = testAccount({ id: 'acc-into' as AccountId, name: 'Into', isDefault: false });
/** In the filed quarter, on both rows that go. */
const sale = testEntry({
  id: 'e-sale' as EntryId,
  accountId: from.id,
  categoryId: sales.id,
  direction: 'inflow',
  occurredOn: '2026-08-01' as CivilDate,
  bookId: 'home' as BookId,
});

let database: Database;
afterEach(() => {
  database.tracker.stop();
});

async function open() {
  database = await openBinDatabase();
  await writeBin(database, [
    ...categorySeed([sales, other]),
    ...[from, into].map(accountStatement),
    createEntryStatement(sale),
    taxFilingStatement(testTaxFiling('q3', { filedFigures: FIGURES })),
  ]);
}

const filingRows = () => database.client.query('SELECT * FROM tax_filings');
const saleRow = () =>
  database.client.query('SELECT account_id, category_id FROM entries WHERE id = ?', [sale.id]);

async function categoryMerge(): Promise<Statement[]> {
  const planned = await mergeCategoryStatements(database.client, sales, other, NOW);
  if (!planned.ok) throw new Error(planned.error);
  return planned.value;
}

describe('the figures of a filed return whose Entries a merge moves', () => {
  it.each([
    ['Category', categoryMerge, { account_id: from.id, category_id: other.id }],
    [
      'Account',
      () => mergeAccountStatements(database.client, from, into, NOW),
      { account_id: into.id, category_id: sales.id },
    ],
  ])('stay as filed through the %s Merge', async (_name, merge, moved) => {
    await open();
    const before = await filingRows();
    await writeBin(database, await merge());
    expect(await saleRow()).toEqual([moved]);
    expect(await filingRows()).toEqual(before);
    expect((await listTaxFilings(database.client))[0]?.filedFigures).toEqual(FIGURES);
  });
});
