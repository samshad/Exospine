import { filingPeriodName } from '../tax/filed-return-texts';
import type { RemovedRow } from './bundle';
import type { BinShape } from './bundle-budget';
import type { ItemPayload } from './item';

/** The Tax Filing variant of a delete target, with its Book's name for the title. */
export type TaxFilingDeleteTarget = Extract<ItemPayload, { type: 'tax-filing' }> & {
  /** Null for a filing for all business Books. */
  readonly bookName: string | null;
};

/** The one row a Tax Filing delete removes; its marker is stamped in SQL from the live row. */
export const taxFilingRemovedRows = (target: TaxFilingDeleteTarget): RemovedRow[] => [
  { table: 'tax_filings', id: target.filing.id, updatedAt: 0 },
];

/**
 * The Recently Deleted item of an unmarked Tax Filing: titled by its period and Book, no amount
 * or date. It names its Book, when it has one, and no Account or Category.
 */
export function describeTaxFiling({ filing, bookName }: TaxFilingDeleteTarget): BinShape {
  const period = filingPeriodName(filing);
  return {
    itemType: 'tax-filing',
    itemId: filing.id,
    payload: { type: 'tax-filing', filing },
    title: bookName === null ? period : `${period} · ${bookName}`,
    amountMinor: null,
    currency: null,
    entryDate: null,
    accountIds: [],
    categoryIds: [],
    bookIds: filing.bookId === null ? [] : [filing.bookId],
  };
}
