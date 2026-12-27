// A Restore is checked on stored rows while another change waits in the Save Tracker (#738).
import { act } from '@testing-library/react';
import { expect, it } from 'vitest';

import {
  type BookId,
  type CategoryId,
  customReportStateJson,
  type SavedReportId,
  taxRateFromThousandths,
  type TaxRateId,
  type TaxRateRecord,
  utcMillis,
} from '@/domain';

import { writeBin } from '../testing/bin-fixture';
import { testBook, testCategory } from '../testing/catalog-fixtures';
import { reportStateOf } from '../testing/saved-report-fixture';
import { testTaxFiling } from '../testing/tax-filing-fixture';
import { waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();

const nameTaken = (name: string) => ({ kind: 'refused', check: { kind: 'name-taken', name } });

it('a Book does not come back beside a waiting one of the same name', async () => {
  const book = testBook({ id: 'old' as BookId, name: 'Studio' });
  const item = await env.bin({ type: 'book', book });
  await env.waits(() => env.hooks.current.book.mutateAsync({ ...book, id: 'new' as BookId }));
  expect(await env.restore(item)).toMatchObject(nameTaken('Studio'));
  expect(await env.count("books WHERE name = 'Studio'")).toBe(1);
  expect(await env.inBin()).toBe(1);
});

it('a Category does not come back beside a waiting one of the same name', async () => {
  const category = testCategory({ id: 'old' as CategoryId, name: 'Pets', parentId: null });
  const item = await env.bin({
    type: 'category',
    category,
    subcategories: [],
    savedTitles: [],
    limits: [],
  });
  await env.waits(() =>
    env.hooks.current.category.mutateAsync({ ...category, id: 'new' as CategoryId }),
  );
  expect(await env.restore(item)).toMatchObject(nameTaken('Pets'));
  expect(await env.count("categories WHERE name = 'Pets'")).toBe(1);
  expect(await env.inBin()).toBe(1);
});

it('a Tax Rate does not come back beside a waiting one of the same name', async () => {
  const rate = taxRateFromThousandths(5000);
  if (!rate.ok) throw new Error('rate');
  const taxRate: TaxRateRecord = {
    id: 'old' as TaxRateId,
    name: 'GST',
    label: 'GST',
    rate: rate.value,
    isDefault: false,
    isArchived: false,
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
  };
  const item = await env.bin({ type: 'tax-rate', taxRate });
  await env.waits(() => env.hooks.current.rate.mutateAsync({ ...taxRate, id: 'new' as TaxRateId }));
  expect(await env.restore(item)).toMatchObject(nameTaken('GST'));
  expect(await env.count("tax_rates WHERE name = 'GST'")).toBe(1);
  expect(await env.inBin()).toBe(1);
});

const report = (name: string) => ({
  type: 'saved-report' as const,
  report: {
    id: 'old' as SavedReportId,
    name,
    state: reportStateOf({}),
    sortOrder: 0,
    createdAt: utcMillis(1),
    updatedAt: utcMillis(1),
  },
});
const createReport = (name: string) =>
  env.hooks.current.report.mutateAsync({
    id: 'new' as SavedReportId,
    name,
    state: reportStateOf({}),
  });

it('a Saved Report does not come back beside a waiting one of the same name', async () => {
  const item = await env.bin(report('Trips'));
  await env.waits(() => createReport('Trips'));
  expect(await env.restore(item)).toMatchObject(nameTaken('Trips'));
  expect(await env.count('saved_reports')).toBe(1);
  expect(await env.inBin()).toBe(1);
});

it('a Saved Report does not come back as number 201', async () => {
  const item = await env.bin(report('Trips'));
  await writeBin(env.database, [
    {
      sql: `WITH RECURSIVE n(i) AS (SELECT 1 UNION ALL SELECT i + 1 FROM n WHERE i < 199)
        INSERT INTO saved_reports (id, name, filter, sort_order, created_at, updated_at)
        SELECT 'r' || i, 'r' || i, ?, i, 1, 1 FROM n`,
      params: [customReportStateJson(reportStateOf({}))],
    },
  ]);
  await env.waits(() => createReport('Number 200'));
  expect(await env.restore(item)).toMatchObject({ check: { kind: 'saved-reports-full' } });
  expect(await env.count('saved_reports')).toBe(200);
  expect(await env.inBin()).toBe(1);
});

const fileAgain = () =>
  env.hooks.current.filing.mutateAsync({ filing: testTaxFiling('new'), isNew: true });
const binFiling = () =>
  env.bin({ type: 'tax-filing', filing: testTaxFiling('old'), bookName: null });

it('a Tax Filing does not come back beside a waiting one of the same return', async () => {
  const item = await binFiling();
  await env.waits(fileAgain);
  expect(await env.restore(item)).toMatchObject({ check: { kind: 'period-already-filed' } });
  expect(await env.count('tax_filings')).toBe(1);
  expect(await env.inBin()).toBe(1);
});

async function sentTwice(press: () => Promise<unknown>, edit: string) {
  const works = env.storage.transaction.bind(env.storage);
  env.storage.transaction = async (sent) => {
    await works(sent);
    throw new Error('answer lost');
  };
  await act(() => expect(press()).rejects.toThrow('Not saved yet'));
  env.storage.transaction = works;
  await works([{ sql: edit }]);
  await act(() => env.database.tracker.flush());
}

it('a kept Restore of a Book sent twice brings one row back and leaves a later edit', async () => {
  const item = await env.bin({
    type: 'book',
    book: testBook({ id: 'old' as BookId, name: 'Old' }),
  });
  await sentTwice(() => env.restore(item), "UPDATE books SET name = 'Edited' WHERE id = 'old'");
  expect(await env.count("books WHERE id = 'old' AND name = 'Edited'")).toBe(1);
  expect(await env.inBin()).toBe(0);
});

it('a kept Restore of a Subcategory sent twice leaves a later edit', async () => {
  const item = await env.subInBin();
  await sentTwice(
    () => env.restore(item),
    "UPDATE categories SET name = 'Edited' WHERE id = 'sub'",
  );
  expect(await env.count("categories WHERE id = 'sub' AND name = 'Edited'")).toBe(1);
  expect(await env.count("categories WHERE id IN ('a', 'b', 'sub')")).toBe(3);
  expect(await env.inBin()).toBe(0);
});
