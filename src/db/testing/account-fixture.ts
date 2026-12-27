import { type Account, type AccountId, type CurrencyCode } from '@/domain';

import type { Statement } from '../client/db-client';

/** A valid open Chequing Account in CAD; override any field. */
export function testAccount(overrides: Partial<Account> = {}): Account {
  return {
    id: 'acc-1' as AccountId,
    name: 'Chequing',
    type: 'checking',
    last4: null,
    currency: 'CAD' as CurrencyCode,
    defaultBookId: null,
    colour: null,
    sortOrder: 5,
    isDefault: false,
    isClosed: false,
    ...overrides,
  };
}

/**
 * One insert that stores the Account exactly as given, for tests that need it already saved.
 * Unlike a real create it keeps `sortOrder`, `isDefault` and `isClosed`. Stored `created_at`
 * and `updated_at` are 0.
 */
export function accountStatement(account: Account): Statement {
  return {
    sql: `INSERT INTO accounts (id, name, account_type, last4, currency, default_book_id, colour,
        sort_order, is_default, is_closed, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0)`,
    params: [
      account.id,
      account.name,
      account.type,
      account.last4,
      account.currency,
      account.defaultBookId,
      account.colour,
      account.sortOrder,
      account.isDefault ? 1 : 0,
      account.isClosed ? 1 : 0,
    ],
  };
}
