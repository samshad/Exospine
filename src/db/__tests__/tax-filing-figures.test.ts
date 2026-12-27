// @vitest-environment node
import {
  type BookId,
  type CategoryId,
  type CivilDate,
  type CurrencyCode,
  EMPTY_FILTER,
  type Entry,
  type EntryId,
  type MinorUnits,
  parseTaxRate,
  taxPeriodTotals,
  utcMillis,
} from '@/domain';
import { expect, it } from 'vitest';

import { taxReportNarrowing } from '../hooks/tax-report-narrowing';
import { sqlContext } from '../hooks/use-filtered-entries';
import { createBookStatement, listBooks } from '../repositories/books-repository';
import { listCategories } from '../repositories/categories-repository';
import {
  createEntryStatement,
  updateEntryEditorFieldsStatement,
} from '../repositories/entries-repository';
import { filteredBreakdownGroups } from '../repositories/filtered-totals';
import { planSaveTaxFiling } from '../repositories/tax-filing-save-repository';
import { listTaxFilings } from '../repositories/tax-filings-repository';
import type { Database } from '../startup/start-database';
import { openBinDatabase, writeBin } from '../testing/bin-fixture';
import { testBook, testCategory, categorySeed } from '../testing/catalog-fixtures';
import { testEntry } from '../testing/entry-fixture';
import { testTaxFiling } from '../testing/tax-filing-fixture';

const Q1 = { from: '2026-01-01' as CivilDate, to: '2026-03-31' as CivilDate };
const studio = testBook({ id: 'studio' as BookId, name: 'Design Studio' });
const sales = testCategory({ id: 'cat-invoices' as CategoryId, name: 'Invoices', kind: 'income' });

const rate = parseTaxRate('10');
if (!rate.ok) throw new Error('bad rate');
const taxRate = rate.value;

/** An invoice with 10% tax inside its amount. */
const invoice = (id: string, on: string, amount: number, tax: number): Entry =>
  testEntry({
    id: id as EntryId,
    categoryId: sales.id,
    direction: 'inflow',
    bookId: studio.id,
    occurredOn: on as CivilDate,
    amount: amount as MinorUnits,
    taxRate,
    taxAmount: tax as MinorUnits,
  });

/** The Q1 net tax, read the way the Tax Report reads it. */
async function netOfQ1({ client }: Database) {
  const books = await listBooks(client);
  const context = await sqlContext(
    client,
    { kind: 'all' },
    taxReportNarrowing('business', books, 'counted'),
  );
  const groups = await filteredBreakdownGroups(client, { ...EMPTY_FILTER, ...Q1 }, context);
  const blocks = taxPeriodTotals(groups, 'business', books, await listCategories(client));
  return blocks.map(({ currency, figures }) => [currency, figures.netTax]);
}

it('stores the figures handed in, also when an Entry changed after they were taken', async () => {
  const database = await openBinDatabase();
  const { client } = database;
  const march = invoice('march', '2026-03-10', 44_000, 4_000);
  await writeBin(database, [
    createBookStatement(studio, utcMillis(1)),
    ...categorySeed([sales]),
    createEntryStatement(march),
  ]);
  const taken = [
    {
      currency: 'CAD' as CurrencyCode,
      collected: 4_000 as MinorUnits,
      paid: 0 as MinorUnits,
      income: 40_000 as MinorUnits,
      expenses: 0 as MinorUnits,
    },
  ];
  const changed = { ...march, amount: 59_400 as MinorUnits, taxAmount: 5_400 as MinorUnits };
  await writeBin(database, [updateEntryEditorFieldsStatement(changed, ['amount', 'taxAmount'])]);

  const filing = testTaxFiling('q1', { filedFigures: taken });
  const plan = await planSaveTaxFiling(client, { filing, isNew: true }, utcMillis(2));
  await writeBin(database, plan.statements);

  expect((await listTaxFilings(client))[0]?.filedFigures).toEqual(taken);
  database.tracker.stop();
});

it('a filing still holds the 120.00 that was filed after a March invoice makes it 134.00', async () => {
  const database = await openBinDatabase();
  const { client } = database;
  const march = invoice('march', '2026-03-10', 44_000, 4_000);
  await writeBin(database, [
    createBookStatement(studio, utcMillis(1)),
    ...categorySeed([sales]),
    createEntryStatement(invoice('january', '2026-01-15', 88_000, 8_000)),
    createEntryStatement(march),
  ]);
  expect(await netOfQ1(database)).toEqual([['CAD', 12_000]]);

  const filing = testTaxFiling('q1', {
    periodStart: Q1.from,
    periodEnd: Q1.to,
    filedOn: '2026-04-15' as CivilDate,
    filedFigures: [
      {
        currency: 'CAD' as CurrencyCode,
        collected: 12_000 as MinorUnits,
        paid: 0 as MinorUnits,
        income: 120_000 as MinorUnits,
        expenses: 0 as MinorUnits,
      },
    ],
  });
  const plan = await planSaveTaxFiling(client, { filing, isNew: true }, utcMillis(2));
  expect(plan.result.kind).toBe('saved');
  await writeBin(database, plan.statements);

  const changed = { ...march, amount: 59_400 as MinorUnits, taxAmount: 5_400 as MinorUnits };
  await writeBin(database, [updateEntryEditorFieldsStatement(changed, ['amount', 'taxAmount'])]);
  expect(await netOfQ1(database)).toEqual([['CAD', 13_400]]);

  const kept = {
    returned: await listTaxFilings(client),
    stored: await client.query('SELECT * FROM tax_filings'),
  };
  expect(kept.returned).toHaveLength(1);
  // The net that was filed, in minor units, wherever and in whatever shape the filing keeps it.
  expect(JSON.stringify(kept.returned)).toMatch(/\b12000\b/);
  expect(JSON.stringify(kept.stored)).toMatch(/\b12000\b/);
});
