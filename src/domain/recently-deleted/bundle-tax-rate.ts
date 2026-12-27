import type { RemovedRow } from './bundle';
import type { BinShape } from './bundle-budget';
import type { ItemPayload } from './item';

/** The Tax Rate variant of a delete target. */
export type TaxRateDeleteTarget = Extract<ItemPayload, { type: 'tax-rate' }>;

/** The one row a Tax Rate delete removes; its marker is stamped in SQL from the live row. */
export const taxRateRemovedRows = (target: TaxRateDeleteTarget): RemovedRow[] => [
  { table: 'tax_rates', id: target.taxRate.id, updatedAt: 0 },
];

/** The Recently Deleted item of a deleted Tax Rate: titled by its Name (D5), no amount, names nothing. */
export function describeTaxRate(target: TaxRateDeleteTarget): BinShape {
  return {
    itemType: 'tax-rate',
    itemId: target.taxRate.id,
    payload: target,
    title: target.taxRate.name,
    amountMinor: null,
    currency: null,
    entryDate: null,
    accountIds: [],
    categoryIds: [],
    bookIds: [],
  };
}
