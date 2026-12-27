import type { BookId } from '../books/book';
import { err, ok, type Result } from '../result';
import type { CurrencyCode } from '../money/currency-code';

export type AccountId = string & { readonly __brand: 'AccountId' };

/** Non-empty, no leading or trailing spaces; the only way to make an AccountId from text. */
export function parseAccountId(raw: string): Result<AccountId, 'invalid-account-id'> {
  if (raw === '' || raw !== raw.trim()) return err('invalid-account-id');
  return ok(raw as AccountId);
}

/** The Default Account has a fixed id and can be renamed (ADR 0001). */
export const DEFAULT_ACCOUNT_ID = 'default' as AccountId;
export const DEFAULT_ACCOUNT_NAME = 'Cash';

export type AccountType =
  'checking' | 'savings' | 'credit-card' | 'cash' | 'digital-wallet' | 'investment' | 'other';

export const ACCOUNT_TYPES: readonly AccountType[] = [
  'checking',
  'savings',
  'credit-card',
  'cash',
  'digital-wallet',
  'investment',
  'other',
];

export interface Account {
  readonly id: AccountId;
  readonly name: string;
  readonly type: AccountType;
  readonly last4: string | null;
  readonly currency: CurrencyCode;
  readonly defaultBookId: BookId | null;
  readonly colour: number | null;
  readonly sortOrder: number;
  readonly isDefault: boolean;
  readonly isClosed: boolean;
}
