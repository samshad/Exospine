import {
  type Account,
  type CategoryKind,
  type CurrencyInfo,
  directionFor,
  type Entry,
  formatAmount,
  type NumberMarks,
  transferSources,
  transferTargets,
} from '@/domain';

import { type EntryForm } from './entry-form';
import { goalTurned } from './sections/goal';
import { carrySlices, noteOfSlices, type TransferCarry } from './sections/section-carry';
import type { SectionSlices } from './sections/section-model';
import type { TransferForm } from './transfer-form';
import { type CarriedNote, initialTransferForm } from './transfer-form';

/** The convert form for a Standard Entry: its own Account is fixed as From (outflow) or To (inflow), the other is open. */
export function formFromConvert(
  entry: Entry,
  currency: CurrencyInfo,
  marks?: NumberMarks,
): TransferForm {
  const own = entry.accountId;
  const outflow = entry.direction === 'outflow';
  return {
    ...initialTransferForm({ today: entry.occurredOn, fromId: outflow ? own : null }),
    toId: outflow ? null : own,
    amountText: formatAmount(entry.amount, currency, marks),
    occurredOn: entry.occurredOn,
    timeOfDay: entry.timeOfDay,
    title: entry.title,
    note: entry.note,
  };
}

/** What the From and To pickers offer on the convert form: the Entry's Account alone on its side. */
export function convertOptions(
  entry: Entry,
  accounts: readonly Account[],
): { sources: readonly Account[]; targets: readonly Account[] } {
  const own = accounts.filter((account) => account.id === entry.accountId);
  const [ownAccount] = own;
  if (ownAccount === undefined) return { sources: [], targets: [] };
  return entry.direction === 'outflow'
    ? { sources: own, targets: transferTargets(ownAccount, accounts) }
    : { sources: transferSources(ownAccount, accounts), targets: own };
}

/** The Entry form's shared fields carried to the convert form; the Accounts stay the Entry's own. */
export function convertCarryFromEntry(form: EntryForm, note: string): Partial<TransferForm> {
  return {
    amountText: form.amountText,
    occurredOn: form.occurredOn,
    timeOfDay: form.timeOfDay,
    title: form.title,
    note,
  };
}

/** What the Entry form hands the convert form: the shared fields, and the sections both forms have. */
export function convertSeed(
  form: EntryForm,
  slices: SectionSlices,
  sections: Parameters<typeof carrySlices>[1],
): TransferCarry {
  return {
    core: convertCarryFromEntry(form, noteOfSlices(slices)),
    slices: goalTurned(carrySlices(slices, sections), directionFor(form.mode, form.isRefund)),
  };
}

/** Back to the Entry form as Expense or Income: the shared fields and the chosen mode carry over. */
export function entryCarryFromConvert(
  form: TransferForm,
  mode: CategoryKind,
): Partial<EntryForm> & CarriedNote {
  return {
    mode,
    amountText: form.amountText,
    occurredOn: form.occurredOn,
    timeOfDay: form.timeOfDay,
    title: form.title,
    note: form.note,
  };
}

/**
 * The Entry form to return to: as it was before converting (unsaved Account or Category edits
 * kept), with the carried fields on top. A new mode drops the Category, as choosing it would.
 */
export function backFromConvert(back: EntryForm, carry: Partial<EntryForm>): Partial<EntryForm> {
  const sameMode = carry.mode === undefined || carry.mode === back.mode;
  return {
    ...back,
    ...carry,
    ...(sameMode ? {} : { categoryId: null, subcategoryId: null, categoryWasAutoFilled: false }),
  };
}

/**
 * The Entry to convert, with the Account and Direction showing on the Entry form (saved or not)
 * in place of the stored ones, like the other carried fields. The currency follows the Account.
 * Its Budget links go in `standardToTransfer` (a Transfer never counts, story 66); `CONVERT_CLEARS` writes that.
 */
export function convertSource(saved: Entry, form: EntryForm, accounts: readonly Account[]): Entry {
  const account = accounts.find((candidate) => candidate.id === form.accountId);
  if (account === undefined) return saved;
  return {
    ...saved,
    accountId: account.id,
    currency: account.currency,
    direction: directionFor(form.mode, form.isRefund),
  };
}
