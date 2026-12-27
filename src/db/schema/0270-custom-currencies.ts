import type { Migration } from './migrate';

/** User-defined Custom Currencies (02 §2.14). No SQL foreign keys (ADR 0009). */
export const migration0270CustomCurrencies: Migration = {
  id: '0270-custom-currencies',
  statements: [
    `CREATE TABLE IF NOT EXISTS custom_currencies (
      id TEXT PRIMARY KEY,
      code TEXT NOT NULL UNIQUE,
      name TEXT NOT NULL,
      symbol TEXT NOT NULL DEFAULT '',
      exponent INTEGER NOT NULL,
      created_at INTEGER NOT NULL,
      updated_at INTEGER NOT NULL
    )`,
  ],
};
