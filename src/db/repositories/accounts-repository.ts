import {
  ACCOUNT_TYPES,
  type Account,
  type AccountId,
  type AccountType,
  type CurrencyCode,
  DEFAULT_ACCOUNT_ID,
  DEFAULT_ACCOUNT_NAME,
  type Entry,
  oneOf,
  parseAccountId,
  parseBookId,
  parseCurrencyCode,
  type UtcMillis,
} from '@/domain';

import type { ReadClient, Statement } from '../client/db-client';
import { reorderStatements } from './reorder-statements';
import { ACCOUNT_COLUMNS } from './table-columns';
import { createEntryStatement } from './entries-repository';

export { updateAccountStatement } from './account-update-statement';

interface AccountRow extends Record<string, string | number | null> {
  id: string;
  name: string;
  account_type: string;
  last4: string | null;
  currency: string;
  default_book_id: string | null;
  colour: number | null;
  sort_order: number;
  is_default: number;
  is_closed: number;
}

function toAccountType(text: string): AccountType {
  return oneOf(ACCOUNT_TYPES, text) ?? 'other';
}

/** The only place that knows the accounts column names; null if the row is unreadable. */
function rowToAccount(row: AccountRow): Account | null {
  const currency = parseCurrencyCode(row.currency);
  const id = parseAccountId(row.id);
  if (!currency.ok || !id.ok) return null;
  const defaultBookId = row.default_book_id === null ? null : parseBookId(row.default_book_id);
  return {
    id: id.value,
    name: row.name,
    type: toAccountType(row.account_type),
    last4: row.last4,
    currency: currency.value,
    defaultBookId: defaultBookId?.ok ? defaultBookId.value : null,
    colour: row.colour,
    sortOrder: row.sort_order,
    isDefault: row.is_default === 1,
    isClosed: row.is_closed === 1,
  };
}

export async function listAccounts(client: ReadClient): Promise<Account[]> {
  const rows = await client.query<AccountRow>(
    `SELECT id, name, account_type, last4, currency, default_book_id, colour,
        sort_order, is_default, is_closed
      FROM accounts ORDER BY sort_order, created_at, id`,
  );
  return rows.flatMap((row) => rowToAccount(row) ?? []);
}

/** The Default Account (fixed id, "Cash"); a second call changes nothing. */
export function createDefaultAccountStatement(currency: CurrencyCode, now: UtcMillis): Statement {
  return {
    sql: `INSERT OR IGNORE INTO accounts
        (id, name, account_type, currency, is_default, created_at, updated_at)
      VALUES (?, ?, 'cash', ?, 1, ?, ?)`,
    params: [DEFAULT_ACCOUNT_ID, DEFAULT_ACCOUNT_NAME, currency, now, now],
  };
}

/** The new Account lands last; a starting Balance Correction is saved in the same batch. */
export function createAccountStatements(
  account: Account,
  starting: Entry | null,
  now: UtcMillis,
): Statement[] {
  const insert: Statement = {
    sql: `INSERT INTO accounts (${ACCOUNT_COLUMNS.join(', ')})
      SELECT ?, ?, ?, ?, ?, ?, ?, COALESCE(MAX(sort_order), -1) + 1, 0, 0, ?, ?
      FROM accounts`,
    params: [
      account.id,
      account.name,
      account.type,
      account.last4,
      account.currency,
      account.defaultBookId,
      account.colour,
      now,
      now,
    ],
  };
  return starting === null ? [insert] : [insert, createEntryStatement(starting)];
}

/** One update per Account whose place changed; `orderedIds` is the new order. */
export function reorderAccountsStatements(
  current: readonly Account[],
  orderedIds: readonly AccountId[],
  now: UtcMillis,
): Statement[] {
  return reorderStatements('accounts', current, orderedIds, now);
}

export {
  deleteAccountStatements,
  purgeableAccountBinItems,
  purgeAccountBinStatements,
  undoDeleteAccountStatements,
} from './account-delete-repository';
