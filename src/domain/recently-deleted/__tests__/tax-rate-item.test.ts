import { describe, expect, it } from 'vitest';

import {
  buildDeleteBundle,
  checkRestore,
  type RecentlyDeletedItem,
  type TaxRate,
  type TaxRateId,
  type TaxRateRecord,
  utcMillis,
} from '../..';
import { ctx, NOW } from './fixtures';

const rate = (id: string, name: string, over: Partial<TaxRateRecord> = {}): TaxRateRecord => ({
  id: id as TaxRateId,
  name,
  label: 'HST',
  rate: 14_000 as TaxRate,
  isDefault: false,
  isArchived: false,
  sortOrder: 0,
  createdAt: utcMillis(1),
  updatedAt: utcMillis(5_000),
  ...over,
});

function taxRateItem(record: TaxRateRecord): RecentlyDeletedItem {
  const bundle = buildDeleteBundle([{ type: 'tax-rate', taxRate: record }], NOW, 'g1');
  const [item] = bundle.items;
  if (item === undefined) throw new Error('fixture');
  return item;
}

describe('Tax Rate item', () => {
  it('is titled by its Name, with no amount, date or id lists, and one tax_rates marker', () => {
    const record = rate('hst', 'Nova Scotia HST');
    const bundle = buildDeleteBundle([{ type: 'tax-rate', taxRate: record }], NOW, 'g1');

    expect(bundle.items).toHaveLength(1);
    expect(bundle.items[0]).toMatchObject({
      id: 'g1:hst',
      itemType: 'tax-rate',
      itemId: 'hst',
      title: 'Nova Scotia HST',
      amountMinor: null,
      currency: null,
      entryDate: null,
      accountIds: [],
      categoryIds: [],
      bookIds: [],
      payload: { type: 'tax-rate', taxRate: record },
    });
    expect(bundle.markers).toEqual([
      {
        id: 'g1:tax_rates:hst',
        tableName: 'tax_rates',
        rowId: 'hst',
        deletedAt: utcMillis(10_000),
      },
    ]);
  });

  it('two deleted rates with one Label read apart by Name (D5)', () => {
    expect(taxRateItem(rate('a', 'Ontario HST')).title).not.toBe(
      taxRateItem(rate('b', 'Nova Scotia HST')).title,
    );
  });

  it('restores when no live rate has its Name', () => {
    const item = taxRateItem(rate('hst', 'Nova Scotia HST'));
    expect(checkRestore(item, ctx({ taxRates: [rate('gst', 'GST')] }))).toEqual({ kind: 'ok' });
  });

  it('is refused when another rate now has its Name, live or archived (D4)', () => {
    const item = taxRateItem(rate('hst', 'Nova Scotia HST'));
    expect(
      checkRestore(
        item,
        ctx({ taxRates: [rate('new', ' nova scotia hst ', { isArchived: true })] }),
      ),
    ).toEqual({ kind: 'name-taken', name: 'Nova Scotia HST' });
  });
});
