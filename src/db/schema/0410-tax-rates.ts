import type { Migration } from './migrate';

/**
 * Tax Rates, complete (02 §2.10): a named rate with a Label, at most one live default, archived
 * rather than lost. No SQL foreign keys (ADR 0009) and no index: a person keeps a handful of
 * rates. `entries` already has its tax columns (0210), so nothing else changes.
 */
export const migration0410TaxRates: Migration = {
  id: '0410-tax-rates',
  statements: [
    `CREATE TABLE IF NOT EXISTS tax_rates (
      id TEXT PRIMARY KEY,
      name TEXT NOT NULL,
      label TEXT NOT NULL,
      rate INTEGER NOT NULL,
      is_default INTEGER NOT NULL DEFAULT 0,
      is_archived INTEGER NOT NULL DEFAULT 0,
      sort_order INTEGER NOT NULL DEFAULT 0,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
};
