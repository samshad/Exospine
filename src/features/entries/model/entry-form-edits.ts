import {
  type Account,
  autoFillCategory,
  bookAfterAccountMove,
  type BookId,
  type Category,
  type CategoryKind,
  type CategoryPair,
  type Entry,
  newEntryBook,
  type OriginalDateFields,
  type SavedTitle,
} from '@/domain';

import type { EntryBuildContext, EntryForm } from './entry-form';

/** Switches Expense/Income; a Category of the other kind (and its Subcategory) is cleared. */
export function withMode(
  form: EntryForm,
  mode: CategoryKind,
  categories: readonly Category[],
): EntryForm {
  const chosen = categories.find((category) => category.id === form.categoryId);
  const keep = chosen?.kind === mode;
  return {
    ...form,
    mode,
    categoryId: keep ? form.categoryId : null,
    subcategoryId: keep ? form.subcategoryId : null,
    categoryWasAutoFilled: keep ? form.categoryWasAutoFilled : false,
  };
}

/** Sets the Category; a changed Category drops the old Subcategory. */
export function withCategory(form: EntryForm, pair: CategoryPair | null): EntryForm {
  const categoryId = pair?.categoryId ?? null;
  const changed = categoryId !== form.categoryId;
  return {
    ...form,
    categoryId,
    subcategoryId: changed ? (pair?.subcategoryId ?? null) : form.subcategoryId,
  };
}

/** Sets the title and, when a Saved Title matches, fills the Category (never over a hand pick). */
export function withTitle(
  form: EntryForm,
  title: string,
  ctx: { rules: readonly SavedTitle[]; categories: readonly Category[]; isNew: boolean },
): EntryForm {
  const typed = { ...form, title, titleChanged: true };
  const current =
    form.categoryId === null
      ? null
      : { categoryId: form.categoryId, subcategoryId: form.subcategoryId };
  const filled = autoFillCategory(
    title,
    form.mode,
    current,
    { categoryWasAutoFilled: form.categoryWasAutoFilled, titleChanged: true, isNew: ctx.isNew },
    ctx.rules,
    ctx.categories,
  );
  if (filled === null) return typed;
  return { ...typed, ...filled, categoryWasAutoFilled: true };
}

/**
 * Sets the Account; a Book the person picked by hand stays. A new Entry takes the new-Entry Book. A
 * saved Entry or a copy takes `bookAfterAccountMove`, judged from the row as it began.
 */
export function withAccount(
  form: EntryForm,
  account: Account,
  ctx: Pick<EntryBuildContext, 'accounts' | 'books' | 'viewedBook' | 'stored'> & {
    copy: Entry | null;
  },
): EntryForm {
  const next = { ...form, accountId: account.id };
  if (form.bookPickedByHand) return next;
  const began = ctx.stored ?? ctx.copy;
  if (began === null) {
    return { ...next, bookId: newEntryBook(account, ctx.books, ctx.viewedBook) };
  }
  const isCopy = ctx.stored === null;
  return { ...next, bookId: bookAfterAccountMove(began, account, { ...ctx, isCopy }) };
}

export function withBook(form: EntryForm, bookId: BookId): EntryForm {
  return { ...form, bookId, bookPickedByHand: true };
}

/** Whole minutes since midnight as an Entry's `timeOfDay`, which counts seconds. */
export const timeOfDayFromMinutes = (minutes: number): number => minutes * 60;

/** Sets the time to the device's current time, to the minute. */
export function withEditTime(form: EntryForm, nowMinutes: number): EntryForm {
  return { ...form, timeOfDay: timeOfDayFromMinutes(nowMinutes) };
}

const BOTH_DATE_FIELDS: OriginalDateFields = new Set(['occurredOn', 'timeOfDay']);

/** Puts back the stored Entry's date and/or time, whichever `fields` names. */
export function withOriginalDate(
  form: EntryForm,
  stored: Entry,
  fields: OriginalDateFields = BOTH_DATE_FIELDS,
): EntryForm {
  return {
    ...form,
    ...(fields.has('occurredOn') ? { occurredOn: stored.occurredOn } : {}),
    ...(fields.has('timeOfDay') ? { timeOfDay: stored.timeOfDay } : {}),
  };
}

/** The form after "Save & add another": keeps mode, Account, date and Book; clears the rest. */
export function afterSaveAndAddAnother(form: EntryForm): EntryForm {
  return {
    ...form,
    amountText: '',
    title: '',
    timeOfDay: null,
    categoryId: null,
    subcategoryId: null,
    isRefund: false,
    categoryWasAutoFilled: false,
    titleChanged: false,
  };
}

/** True when the form differs from where the editor started (or was last reset to). */
// jscpd:ignore-start -- F9 dirty field list (Leave)
export function isFormDirty(form: EntryForm, initial: EntryForm): boolean {
  return (
    form.mode !== initial.mode ||
    form.amountText !== initial.amountText ||
    form.occurredOn !== initial.occurredOn ||
    form.title !== initial.title ||
    form.accountId !== initial.accountId ||
    form.categoryId !== initial.categoryId ||
    form.subcategoryId !== initial.subcategoryId ||
    form.isRefund !== initial.isRefund ||
    form.timeOfDay !== initial.timeOfDay ||
    form.bookId !== initial.bookId
    // jscpd:ignore-end
  );
}

/** The Account an Entry already sits on stays choosable even once closed (02 §4.4). */
export function openStoredAccount(accounts: readonly Account[], stored: Entry | null): Account[] {
  return accounts.map((account) =>
    account.id === stored?.accountId ? { ...account, isClosed: false } : account,
  );
}
