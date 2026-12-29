import type {
  Account,
  AccountId,
  Book,
  BookId,
  CategoryKind,
  CivilDate,
  CurrencyInfo,
} from '@/domain';
import type { LoadStatus } from '@/shared/lib/load-status';

import type { EntryEditorData } from './entry-editor-data';
import type { EditorView } from './entry-editor-mode';
import type { FormErrors } from './entry-form';
import type { SectionId } from './sections/section-model';
import type { TransferForm } from './transfer-form';

/** The errors left once `patch` has changed the fields they answer. */
export function clearTransferErrors(errors: FormErrors, patch: Partial<TransferForm>): FormErrors {
  const next = { ...errors };
  if ('fromId' in patch) delete next.account;
  if ('toId' in patch || 'fromId' in patch) delete next.toAccount;
  // An Account change can bring another Book with it.
  if ('fromBookId' in patch || 'fromId' in patch) delete next.book;
  if ('toBookId' in patch || 'toId' in patch) delete next.toBook;
  if ('amountText' in patch) delete next.amount;
  return next;
}

/** The core fields the Transfer editor can move focus to: its `focusOrder` and `focusTargets` keys. */
export type TransferFocusKey = 'amount' | 'from' | 'to' | 'fromBook' | 'toBook';

/** Which Transfer field (a core key or a section id) the View moves focus to; a new `tick` asks again. */
export interface TransferFocusRequest {
  field: TransferFocusKey | SectionId;
  tick: number;
}

/** Everything the Transfer editor shows, ready for the View. */
export interface TransferEditorData extends Pick<
  EntryEditorData,
  'notices' | 'chips' | 'saving' | 'writing' | 'kept'
> {
  /** `edit` opens a saved Transfer; `new` a blank one; `convert` turns a Standard Entry into one; `duplicate` is a new one made from a saved Transfer. */
  mode: 'new' | 'edit' | 'convert' | 'duplicate';
  status: LoadStatus;
  /** Mode text, banner and what may change; a locked Transfer has nothing editable. */
  view: EditorView;
  form: TransferForm;
  errors: FormErrors;
  /** Accounts the From picker offers. */
  accounts: readonly Account[];
  /** Open Accounts in From's currency other than From, for To. */
  targets: readonly Account[];
  books: readonly Book[];
  /** The Book each half will be saved with. */
  fromBook: BookId;
  toBook: BookId;
  /** False when the Book of a half is not known (the other half is missing). */
  showBooks: boolean;
  /** Null until From or the Main Currency is known. */
  currency: CurrencyInfo | null;
  today: CivilDate;
  focusRequest: TransferFocusRequest | null;
  change: (patch: Partial<TransferForm>) => void;
  changeFrom: (accountId: AccountId) => void;
  editTime: () => void;
  /** Switches back to the Entry form (Expense or Income, or Standard when converting), carrying the shared fields over. */
  switchMode: (mode: CategoryKind) => void;
  save: () => void;
  saveAndAddAnother: () => void;
  /** The form differs from where it started, so Duplicate must ask before discarding it. */
  dirty: boolean;
  /** Starts a new Transfer from the saved one; nothing is written until Save. */
  duplicate: () => void;
  /** Deletes the saved Transfer at once (no confirm, no discard prompt) and offers Undo. */
  delete: () => void;
  cancel: () => void;
  discard: { open: boolean; saving: boolean; keepEditing: () => void; discard: () => void };
}

/** Which form the editor shows, from what it was opened with. */
export function transferEditorMode(opened: {
  convertFrom: unknown;
  duplicateOf: unknown;
  half: unknown;
}): TransferEditorData['mode'] {
  if (opened.convertFrom !== undefined) return 'convert';
  if (opened.duplicateOf !== undefined) return 'duplicate';
  return opened.half === undefined ? 'new' : 'edit';
}
