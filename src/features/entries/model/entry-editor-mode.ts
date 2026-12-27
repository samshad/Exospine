import {
  type Account,
  BALANCE_CORRECTION_TITLE,
  type EditorActions,
  type EditorField,
  type EditorMode,
  canCopyOff,
  editableFields,
  editorActions,
  editorModeFor,
  originalDateFields,
  type OriginalDateFields,
  type Entry,
  isWaitingInstallment,
  mayHaveSchedule,
  type TransferLock,
  transferLock,
} from '@/domain';

import { LOAN_KIND_TEXT } from '@/shared/lib/loan-text';
import { taxSettlementName } from '@/shared/lib/tax-settlement-text';
import type { LoanRowKind } from './sections/section-model';

export const BALANCE_CORRECTION_BANNER =
  'To change the amount, delete this correction and use Correct balance again.';
/** A waiting one was stored before a correction could no longer have a schedule. */
export const WAITING_CORRECTION_BANNER =
  "This balance correction is never paid. Delete it if you don't need it.";
/** A waiting loan principal or forgiveness row, which only a Backup brings. */
export const WAITING_LOAN_ROW_BANNER =
  "This loan entry is never paid. Delete it if you don't need it.";

/** What the Entry editor shows for one Entry: its mode, editable fields, actions and banner. */
export interface EditorView {
  mode: EditorMode;
  lock: TransferLock;
  editable: ReadonlySet<EditorField>;
  /** Nothing to save here: the footer only closes (a waiting Installment keeps its Date for Mark paid only). */
  readOnly: boolean;
  /** What "Use original date" puts back; empty when it is not offered. */
  originalDate: OriginalDateFields;
  actions: EditorActions;
  banner: string | null;
  /** Fixed text for the Mode row when there is no Expense / Income control. */
  modeText: string | null;
}

export const CLOSED_HALF_BANNER =
  'One side of this transfer is on a Closed Account. Closed accounts are read-only history, so this transfer is locked.';
export const MISSING_HALF_BANNER =
  "The other side of this transfer is missing, so it can't be edited. Delete it from the list.";

/** Fields a loan row never lets the person change: the Loan owns its side, Category and Book. */
const LOAN_LOCKED_FIELDS: readonly EditorField[] = [
  'mode',
  'refund',
  'category',
  'subcategory',
  'book',
];

/** A waiting Installment keeps its Date open: Mark paid pays on the day the person sets. */
const PAID_DATE_FIELDS: readonly EditorField[] = ['occurredOn'];

/**
 * A loan row's view: fixed kind text, no Mode control and no Duplicate. A Principal row, a waiting
 * Installment or a waiting row that is never paid is locked whole (an edit of its amount would move
 * the Installments, #700); a Forgiveness or a No-account payment keeps its Account
 * (02 §4.8, ADR 0036).
 */
function loanView(view: EditorView, kind: LoanRowKind, entry: Entry | null): EditorView {
  const waiting = entry !== null && isWaitingInstallment(entry);
  const neverPaid = entry?.status === 'scheduled' && !mayHaveSchedule(entry.kind);
  const locked = view.mode !== 'standard' || kind === 'loan-principal' || waiting || neverPaid;
  const fixed: readonly EditorField[] = [
    ...LOAN_LOCKED_FIELDS,
    ...(kind === 'loan-forgiveness' || (entry !== null && entry.accountId === null)
      ? (['account'] as const)
      : []),
  ];
  const editable = locked
    ? new Set<EditorField>(waiting && view.mode === 'standard' ? PAID_DATE_FIELDS : [])
    : new Set([...view.editable].filter((field) => !fixed.includes(field)));
  return {
    ...view,
    readOnly: locked,
    editable,
    originalDate: new Set([...view.originalDate].filter((field) => editable.has(field))),
    actions: { ...view.actions, modeControl: false, duplicate: false },
    modeText: LOAN_KIND_TEXT[kind],
    // Only in mode `standard`, where Delete is offered; a Closed Account keeps its own banner.
    banner: view.mode === 'standard' && neverPaid ? WAITING_LOAN_ROW_BANNER : view.banner,
  };
}

/**
 * `pair` is the other half of a Transfer (null when it is missing): undefined for other Entries.
 * `loanKind` is the loan kind the form saves as (the Loan section's link), else null.
 */
export function editorView(
  entry: Entry | null,
  accounts: readonly Account[],
  pair: Entry | null | undefined,
  loanKind: LoanRowKind | null = null,
): EditorView {
  const view = plainView(entry, accounts, pair);
  return loanKind === null ? view : loanView(view, loanKind, entry);
}

function plainView(
  entry: Entry | null,
  accounts: readonly Account[],
  pair: Entry | null | undefined,
): EditorView {
  const mode = editorModeFor(entry, accounts);
  const lock: TransferLock =
    entry?.kind === 'transfer' && pair !== undefined ? transferLock(entry, pair, accounts) : 'none';
  const base = editorActions(mode, lock, entry === null);
  const kind = entry?.kind ?? 'standard';
  // On a Closed Account only a paid Standard Entry offers Copy.
  const noCopy = mode === 'closed' && entry !== null && !canCopyOff(entry);
  const actions = noCopy ? { ...base, copy: false } : base;
  const account = accounts.find((a) => a.id === entry?.accountId);
  const waiting = entry?.status === 'scheduled';
  const editable = editableFields(mode, lock, waiting);
  return {
    mode,
    lock,
    editable,
    readOnly: editable.size === 0,
    originalDate: originalDateFields(mode, lock, waiting),
    actions,
    banner: bannerFor(mode, account, lock, waiting),
    modeText:
      kind === 'balance-correction'
        ? BALANCE_CORRECTION_TITLE
        : kind === 'transfer'
          ? 'Transfer'
          : kind === 'tax-settlement' && entry !== null
            ? taxSettlementName(entry.direction)
            : null,
  };
}

function bannerFor(
  mode: EditorMode,
  account: Account | undefined,
  lock: TransferLock,
  waiting: boolean,
): string | null {
  if (lock === 'closed-half') return CLOSED_HALF_BANNER;
  if (lock === 'missing-half') return MISSING_HALF_BANNER;
  if (mode === 'balance-correction') {
    return waiting ? WAITING_CORRECTION_BANNER : BALANCE_CORRECTION_BANNER;
  }
  if (mode === 'closed' && account) {
    return `${account.name} is a Closed Account. Its entries are read-only history.`;
  }
  return null;
}
