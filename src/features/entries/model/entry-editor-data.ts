import type {
  Account,
  AccountId,
  Book,
  BookId,
  Category,
  CategoryHelp,
  CategoryId,
  CategoryKind,
  CivilDate,
  CurrencyCode,
  CurrencyInfo,
  SavedTitle,
} from '@/domain';
import type { KeptState } from '@/shared/lib/kept-state';
import type { LoadStatus } from '@/shared/lib/load-status';

import type { HeldCopy } from './bulk-move-dialog';
import type { EditorView } from './entry-editor-mode';
import type { EntryForm, FormErrors } from './entry-form';
import type { SectionId, SectionSlices } from './sections/section-model';
import type { TaxConvert } from './tax-convert';

/** The core fields the Entry editor can move focus to: its `focusOrder` and `focusTargets` keys. */
export type EntryFocusKey = 'amount' | 'date' | 'account' | 'category' | 'book';

/** Which editor field (a core key or a section id) the View moves focus to; a new `tick` asks again. */
export interface FocusRequest {
  field: EntryFocusKey | SectionId;
  tick: number;
}

/** Everything the Entry editor shows, ready for the View. */
export interface EntryEditorData {
  mode: 'new' | 'edit';
  /** An Entry to edit could not be opened: a bad id, a read error or no such Entry. */
  loadFailed: boolean;
  /** The editor's mode: which fields are editable, the banner and the footer actions. */
  view: EditorView;
  /** `error` means a needed list could not be read; `loading` means it is still on the way. */
  status: LoadStatus;
  form: EntryForm;
  /** Each section's slice, by section id: what a switch to the Transfer form carries. */
  slices: SectionSlices;
  errors: FormErrors;
  /** The sections' notices, shown under the banner (a dropped link). */
  notices: readonly string[];
  /** The sections' context chips, row 2 ("Budget: [budget]"). */
  chips: readonly string[];
  /** True while a write runs or a kept save waits: every field and what writes is off. */
  saving: boolean;
  /** True while this editor's own write is on its way: Cancel waits for it too. */
  writing: boolean;
  /** The kept save the editor waits for, and the line that says so. */
  kept: KeptState;
  /** A payment of the chosen Loan is held: Save waits for it, the fields stay on. */
  loanWaits: boolean;
  /** The form differs from where it started, so Duplicate must ask before discarding it. */
  dirty: boolean;
  /** Accounts a closed Entry can be copied to: open, same currency. */
  copyTargets: readonly Account[];
  /** The Account the Copy dialog starts on; null when none is preselected. */
  defaultCopyTarget: AccountId | null;
  /** Copy to account opens its own picker. */
  copyOpen: boolean;
  setCopyOpen: (open: boolean) => void;
  /** An earlier copy of this Entry that is not settled yet. */
  copyWaiting: HeldCopy;
  /** The Book a copy on this Account gets; null when there is no Book to tell apart. */
  copyBookNameOf: (accountId: AccountId) => string | null;
  accounts: readonly Account[];
  categories: readonly Category[];
  /** What the Category choice knows of this person's use. */
  help: CategoryHelp;
  books: readonly Book[];
  /** True when editing a stored Entry, so "Use original date" has something to restore. */
  canUseOriginalDate: boolean;
  /** True when the stored Entry's Account no longer exists: the picker reads "Account missing". */
  accountMissing: boolean;
  /** Null until the Accounts are known. */
  currency: CurrencyInfo | null;
  /** When editing, the only currency the Account picker offers. */
  accountCurrency: CurrencyCode | undefined;
  today: CivilDate;
  focusRequest: FocusRequest | null;
  changeMode: (mode: CategoryKind) => void;
  changeTitle: (title: string) => void;
  /** Saved Titles that fit the title being typed. */
  titleSuggestions: readonly SavedTitle[];
  changeAccount: (accountId: AccountId) => void;
  changeCategory: (categoryId: CategoryId, subcategoryId?: CategoryId | null) => void;
  changeBook: (bookId: BookId) => void;
  /** Sets the time to the device's current time. */
  editTime: () => void;
  restoreOriginalDate: () => void;
  change: (patch: Partial<EntryForm>) => void;
  save: () => void;
  saveAndAddAnother: () => void;
  /** Resets the editor to a new Entry made from the saved one; nothing is written until Save. */
  duplicate: () => void;
  /** Writes a copy of the saved Entry on another Account; the editor stays on the original. */
  copyTo: (accountId: AccountId) => void;
  /** Deletes the saved Entry at once (no confirm, no discard prompt) and offers Undo. */
  delete: () => void;
  cancel: () => void;
  /** "Make it a tax payment": its button and window. */
  taxConvert: TaxConvert;
  /** The "Discard changes?" prompt: open while a close is blocked by unsaved edits. */
  discard: { open: boolean; saving: boolean; keepEditing: () => void; discard: () => void };
}

/** The footer's actions both editors offer, as their `view.actions` allow. */
export function footerActions(
  view: EditorView,
  data: {
    dirty: boolean;
    duplicate: () => void;
    delete: () => void;
    cancel: () => void;
    saveAndAddAnother: () => void;
  },
) {
  return {
    duplicate: view.actions.duplicate ? { dirty: data.dirty, duplicate: data.duplicate } : null,
    onDelete: view.actions.delete ? data.delete : null,
    cancel: data.cancel,
    saveAndAddAnother: data.saveAndAddAnother,
  };
}

/** What both editors hand to their frame as it is; the fields are off while a save runs or waits. */
export function frameProps<Focus>(
  data: Pick<EntryEditorData, 'view' | 'saving' | 'kept' | 'save' | 'cancel' | 'discard'> & {
    focusRequest: Focus;
  },
) {
  const { view, focusRequest, saving, kept, save, cancel, discard } = data;
  return { view, focusRequest, off: saving, kept, save, cancel, discard };
}
