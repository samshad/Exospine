import type { Migration } from './migrate';

/**
 * The filed period a tax payment or refund belongs to (ADR 0055). Additive: it joins the `entries`
 * table 0210 made; null on every other Entry, and on every row from before. No foreign key: the
 * payment stays when its Tax Filing is unmarked.
 */
export const migration0442EntryTaxFiling: Migration = {
  id: '0442-entry-tax-filing',
  statements: [`ALTER TABLE entries ADD COLUMN tax_filing_id TEXT`],
};
