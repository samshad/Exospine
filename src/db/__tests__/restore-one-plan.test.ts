// With nothing waiting, the guard of a Restore holds nothing back (#738).
import { expect, it, vi } from 'vitest';

import {
  type BookId,
  type CategoryId,
  type DeleteTarget,
  type SavedReportId,
  taxRateFromThousandths,
  type TaxRateId,
  utcMillis,
} from '@/domain';

import { testBook, testCategory } from '../testing/catalog-fixtures';
import { reportStateOf } from '../testing/saved-report-fixture';
import { testTaxFiling } from '../testing/tax-filing-fixture';
import { waitingDatabase } from './restore-waiting-setup';

const env = waitingDatabase();

const rate = taxRateFromThousandths(5000);
if (!rate.ok) throw new Error('rate');
const stamps = { sortOrder: 0, createdAt: utcMillis(1), updatedAt: utcMillis(1) };

const TARGETS: readonly (readonly [string, DeleteTarget])[] = [
  ['books', { type: 'book', book: testBook({ id: 'old' as BookId, name: 'Old' }) }],
  [
    'categories',
    {
      type: 'category',
      category: testCategory({ id: 'old' as CategoryId, name: 'Old', parentId: null }),
      subcategories: [],
      savedTitles: [],
      limits: [],
    },
  ],
  [
    'tax_rates',
    {
      type: 'tax-rate',
      taxRate: {
        id: 'old' as TaxRateId,
        name: 'Old',
        label: 'Old',
        rate: rate.value,
        isDefault: false,
        isArchived: false,
        ...stamps,
      },
    },
  ],
  [
    'saved_reports',
    {
      type: 'saved-report',
      report: { id: 'old' as SavedReportId, name: 'Old', state: reportStateOf({}), ...stamps },
    },
  ],
  ['tax_filings', { type: 'tax-filing', filing: testTaxFiling('old'), bookName: null }],
];

it.each(TARGETS)('a plain Restore into %s lands in one plan', async (table, target) => {
  const item = await env.bin(target);
  const write = vi.spyOn(env.database.tracker, 'write');
  expect(await env.restore(item)).toMatchObject({ kind: 'restored' });
  expect(write).toHaveBeenCalledOnce();
  expect(await env.count(`${table} WHERE id = 'old'`)).toBe(1);
  expect(await env.inBin()).toBe(0);
});
