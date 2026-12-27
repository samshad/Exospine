import type { Migration } from './migrate';

/**
 * Tax Filings, complete (02 §2.11, ADR 0009): a Tax Period the person has filed a return for. A
 * null label or Book means every one. No SQL foreign keys and no index: a person keeps a handful.
 */
export const migration0440TaxFilings: Migration = {
  id: '0440-tax-filings',
  statements: [
    `CREATE TABLE IF NOT EXISTS tax_filings (
      id TEXT PRIMARY KEY,
      period_start TEXT NOT NULL,
      period_end TEXT NOT NULL,
      filed_on TEXT NOT NULL,
      tax_label TEXT,
      book_id TEXT,
      note TEXT,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
};
