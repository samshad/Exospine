import { type AccountId, DEFAULT_ACCOUNT_ID } from '../accounts/account';
import { preselectedAccountId } from '../accounts/account-primary';
import { HOME_BOOK_ID } from '../books/book';
import { err, ok, type Result } from '../result';
import type { BackupAccountRow, BackupData } from './backup-row-schemas';

export interface BackupReferenceError {
  readonly code: 'broken-reference';
  readonly table: 'accounts' | 'entries' | 'tax_filings';
  readonly rowId: string;
  readonly message: string;
}

/** Validates app-level referential integrity across restored tables (Entry -> Account/Book, Account and Tax Filing -> Book). */
export function validateRestoredReferences(data: BackupData): Result<void, BackupReferenceError> {
  const accountIds = new Set(data.accounts.map((a) => a.id));
  const bookIds = new Set(data.books.map((b) => b.id));

  for (const account of data.accounts) {
    if (
      account.default_book_id !== null &&
      account.default_book_id !== HOME_BOOK_ID &&
      !bookIds.has(account.default_book_id)
    ) {
      return err({
        code: 'broken-reference',
        table: 'accounts',
        rowId: account.id,
        message: `Account "${account.id}" references missing Book "${account.default_book_id}"`,
      });
    }
  }

  for (const entry of data.entries) {
    if (entry.account_id !== null && !accountIds.has(entry.account_id)) {
      return err({
        code: 'broken-reference',
        table: 'entries',
        rowId: entry.id,
        message: `Entry "${entry.id}" references missing Account "${entry.account_id}"`,
      });
    }
    if (entry.book_id !== null && entry.book_id !== HOME_BOOK_ID && !bookIds.has(entry.book_id)) {
      return err({
        code: 'broken-reference',
        table: 'entries',
        rowId: entry.id,
        message: `Entry "${entry.id}" references missing Book "${entry.book_id}"`,
      });
    }
  }

  for (const filing of data.tax_filings) {
    if (
      filing.book_id !== null &&
      filing.book_id !== HOME_BOOK_ID &&
      !bookIds.has(filing.book_id)
    ) {
      return err({
        code: 'broken-reference',
        table: 'tax_filings',
        rowId: filing.id,
        message: `Tax Filing "${filing.id}" references missing Book "${filing.book_id}"`,
      });
    }
  }

  return ok(undefined);
}

/**
 * Resolves the device's `primaryAccountId` after a Backup restore:
 * keeps `currentPrimaryId` if it matches an open restored Account;
 * otherwise falls back to the open Default Account, else the first open Account, else null.
 */
export function resolveRestoredPrimaryAccountId(
  accounts: readonly BackupAccountRow[],
  currentPrimaryId: AccountId | null,
): AccountId | null {
  const restored = accounts.map((row) => ({
    id: row.id as AccountId,
    // The Default Account is known by its flag or by its fixed id.
    isDefault: row.is_default === 1 || row.id === DEFAULT_ACCOUNT_ID,
    isClosed: row.is_closed !== 0,
  }));
  return preselectedAccountId(restored, currentPrimaryId);
}
