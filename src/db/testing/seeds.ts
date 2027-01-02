import {
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  type Entry,
  STARTER_CATEGORIES,
  utcMillis,
} from '@/domain';

import type { Statement } from '../client/db-client';
import { createEntryStatement } from '../repositories/entries-repository';
import { confirmMainCurrencyStatements } from '../repositories/first-run-repository';
import { setMainCurrencyStatement } from '../repositories/settings-repository';

/**
 * A person who set the app up before the full list of Categories (#967): the Main Currency, the
 * Cash Account and the 12 Starter Categories. It writes its own rows, so that a change of the real
 * first run reaches only the tests that use `newPersonSeed`. Rows that exist stay as they are.
 */
export function firstRunSeed(code: CurrencyCode): Statement[] {
  return [
    setMainCurrencyStatement(code, utcMillis(0)),
    {
      sql: `INSERT OR IGNORE INTO accounts (id, name, account_type, currency, sort_order, is_default,
          created_at, updated_at)
        VALUES (?, 'Cash', 'cash', ?, 0, 1, 0, 0)`,
      params: [DEFAULT_ACCOUNT_ID, code],
    },
    ...STARTER_CATEGORIES.map(({ id, name, kind, sortOrder }) => ({
      sql: `INSERT OR IGNORE INTO categories (id, name, kind, sort_order, created_at, updated_at)
        VALUES (?, ?, ?, ?, 0, 0)`,
      params: [id, name, kind, sortOrder],
    })),
  ];
}

/** A person who sets the app up now: what the real first run saves. */
export function newPersonSeed(code: CurrencyCode): Statement[] {
  return confirmMainCurrencyStatements(code, utcMillis(0));
}

/** One insert per Entry, for tests that need rows already stored. */
export function entrySeed(entries: readonly Entry[]): Statement[] {
  return entries.map(createEntryStatement);
}
