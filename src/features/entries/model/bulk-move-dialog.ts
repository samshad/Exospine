import type { Account, AccountId, Book, BookId, CurrencyCode } from '@/domain';

/** What the bulk Account dialog needs. */
export interface BulkAccountDialogData {
  eligible: number;
  selected: number;
  /** Open Accounts in the one currency the rows can move to. */
  targets: readonly Account[];
  currency: CurrencyCode;
  saving: boolean;
  onMove: (accountId: AccountId) => void;
  onCancel: () => void;
}

/** What the bulk Book dialog needs. */
export interface BulkBookDialogData {
  eligible: number;
  selected: number;
  books: readonly Book[];
  /** The first eligible row's Book (D14); null when that one is archived. */
  initialBookId: BookId | null;
  saving: boolean;
  onMove: (bookId: BookId) => void;
  onCancel: () => void;
}

/** A copy that the Copy dialog must wait for. */
export interface HeldCopy {
  /** A copy of one of these Entries is not surely settled: Copy is off. */
  readonly held: boolean;
  /** Changes the Save Tracker holds, for the line that says why; 0 shows no line. */
  readonly unsavedCount: number;
}

/** The Copy to account dialog's data: the existing `CopyToAccountDialog` takes it as props. */
export interface BulkCopyDialogData {
  targets: readonly Account[];
  defaultId: AccountId | null;
  currency: CurrencyCode;
  saving: boolean;
  waiting: HeldCopy;
  /** The Book the copies on this Account get; null when there is no Book to tell apart. */
  bookNameOf: (accountId: AccountId) => string | null;
  onCopy: (accountId: AccountId) => void;
  onCancel: () => void;
}
