import type { Account } from '../accounts/account';
import { isOnClosedAccount } from '../accounts/account-guards';
import type { Entry } from './entry';
import type { EntryKind } from './entry-facts';

/** What the Entry editor is showing. `closed` wins: a Closed Account's Entry is read-only history. */
export type EditorMode =
  'standard' | 'transfer' | 'balance-correction' | 'tax-settlement' | 'closed';

export type EditorField =
  | 'mode'
  | 'amount'
  | 'refund'
  | 'account'
  | 'toAccount'
  | 'title'
  | 'occurredOn'
  | 'timeOfDay'
  | 'category'
  | 'subcategory'
  | 'book'
  | 'note'
  | 'equivalent'
  | 'tax';

/** Whether one side of a Transfer stops the pair being edited. */
export type TransferLock = 'none' | 'closed-half' | 'missing-half';

export interface EditorActions {
  duplicate: boolean;
  copy: boolean;
  modeControl: boolean;
  /** Delete is offered for a saved Entry or Transfer that is not read-only history (ADR 0017). */
  delete: boolean;
}

/** The editor mode of an Entry; a new Entry (null) is Standard. */
export function editorModeFor(entry: Entry | null, accounts: readonly Account[]): EditorMode {
  if (entry === null) return 'standard';
  if (isOnClosedAccount(entry, accounts)) return 'closed';
  if (entry.kind === 'transfer') return 'transfer';
  if (entry.kind === 'balance-correction') return 'balance-correction';
  if (entry.kind === 'tax-settlement') return 'tax-settlement';
  return 'standard';
}

const STANDARD_FIELDS: readonly EditorField[] = [
  'mode',
  'amount',
  'refund',
  'account',
  'title',
  'occurredOn',
  'timeOfDay',
  'category',
  'subcategory',
  'book',
  'note',
  'equivalent',
  'tax',
];
const TRANSFER_FIELDS: readonly EditorField[] = [
  'amount',
  'account',
  'toAccount',
  'title',
  'occurredOn',
  'timeOfDay',
  'book',
  'note',
];
const CORRECTION_FIELDS: readonly EditorField[] = ['occurredOn', 'note'];
// No Category and no Tax: it is neither income nor expense (#706).
const TAX_SETTLEMENT_FIELDS: readonly EditorField[] = [
  'amount',
  'account',
  'title',
  'occurredOn',
  'timeOfDay',
  'note',
];

/**
 * Whether an Entry of this kind may have a schedule. A Balance Correction is a count made on one
 * day, so it never waits and never repeats (ADR 0014). Nor may a loan principal or loan forgiveness
 * row: only a loan payment (an Installment) waits for its day. A tax payment or refund is written
 * when the money has moved (#706).
 */
export const mayHaveSchedule = (kind: EntryKind): boolean =>
  kind !== 'balance-correction' &&
  kind !== 'loan-principal' &&
  kind !== 'loan-forgiveness' &&
  kind !== 'tax-settlement';

/**
 * The fields a person may change in this mode. A waiting Balance Correction (stored before the
 * rule above) keeps its date: only the note is open. A waiting tax payment or refund, which only a
 * file changed by hand can hold, is read-only (#706).
 */
export function editableFields(
  mode: EditorMode,
  lock: TransferLock,
  waiting = false,
): ReadonlySet<EditorField> {
  if (mode === 'standard') return new Set(STANDARD_FIELDS);
  if (mode === 'transfer') return new Set(lock === 'none' ? TRANSFER_FIELDS : []);
  if (mode === 'balance-correction') return new Set(waiting ? ['note'] : CORRECTION_FIELDS);
  if (mode === 'tax-settlement') return new Set(waiting ? [] : TAX_SETTLEMENT_FIELDS);
  return new Set();
}

/** The date fields "Use original date" restores. */
export type OriginalDateFields = ReadonlySet<'occurredOn' | 'timeOfDay'>;

/**
 * What "Use original date" puts back on a stored Entry: the date when it is editable, plus the time
 * when that is editable too (a Balance Correction keeps its time). Empty: not offered.
 */
export function originalDateFields(
  mode: EditorMode,
  lock: TransferLock,
  waiting = false,
): OriginalDateFields {
  const editable = editableFields(mode, lock, waiting);
  const fields = new Set<'occurredOn' | 'timeOfDay'>();
  if (editable.has('occurredOn')) fields.add('occurredOn');
  if (editable.has('timeOfDay') && editable.has('occurredOn')) fields.add('timeOfDay');
  return fields;
}

/**
 * Which footer actions and mode control apply; a new Entry has no Duplicate, Copy or Delete.
 * A Transfer with a half missing still offers Delete (it removes the half that exists); one with
 * a half on a Closed Account is read-only history and does not.
 */
export function editorActions(mode: EditorMode, lock: TransferLock, isNew: boolean): EditorActions {
  // A Closed Account's Entry is read-only history, so it gets no Expense / Income / Transfer tabs.
  const modeControl = mode === 'standard' || (mode === 'transfer' && isNew);
  const none = { duplicate: false, copy: false, modeControl, delete: false };
  if (isNew) return none;
  if (mode === 'standard') return { ...none, duplicate: true, delete: true };
  if (mode === 'transfer') {
    return { ...none, duplicate: lock === 'none', delete: lock !== 'closed-half' };
  }
  if (mode === 'closed') return { ...none, copy: true };
  return { ...none, delete: true };
}
