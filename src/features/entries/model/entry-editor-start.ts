import {
  type Account,
  type AccountId,
  accountForNewEntry,
  accountMissing,
  type Book,
  type BookScope,
  type Category,
  type CivilDate,
  type CurrencyInfo,
  type Entry,
  newEntryBook,
  type NumberMarks,
  upcomingDate,
  viewedBookOf,
} from '@/domain';

import { type EntryForm, formFromEntry, initialNewForm } from './entry-form';
import { type AmountLookups, type EntryStart, startAmountText, startCore } from './entry-start';

export interface EntryEditorStartInput {
  editing: boolean;
  duplicateSource: Entry | null;
  shownRow: Entry | null;
  storedCurrencyInfo: CurrencyInfo | null;
  startOption: EntryStart | undefined;
  openedOn: CivilDate;
  accountsData: readonly Account[] | undefined;
  accountList: readonly Account[];
  primaryAccountId: AccountId | null;
  accountParam: string | undefined;
  bookList: readonly Book[];
  viewedBookScope: BookScope;
  categoryList: readonly Category[];
  marks: NumberMarks;
  amountLookups: AmountLookups;
  currencyOf: (accountId: AccountId | null) => CurrencyInfo | null;
}

export interface EntryEditorStartState {
  viewedBookValue: Book | undefined;
  startEntry: Entry | null;
  opening: EntryStart | undefined;
  missing: boolean;
  start: EntryForm;
}

/** Pure starting-form state for the Entry editor (new, edit, or duplicate). */
export function entryEditorStart(input: EntryEditorStartInput): EntryEditorStartState {
  const {
    editing,
    duplicateSource,
    shownRow,
    storedCurrencyInfo,
    startOption,
    openedOn,
    accountsData,
    accountList,
    primaryAccountId,
    accountParam,
    bookList,
    viewedBookScope,
    categoryList,
    marks,
    amountLookups,
    currencyOf,
  } = input;
  const viewedBookValue = viewedBookOf(viewedBookScope, bookList);
  const defaultAccountId = accountForNewEntry(accountList, primaryAccountId, accountParam ?? null);
  const defaultAccount = accountList.find((account) => account.id === defaultAccountId);
  const startEntry = duplicateSource ?? shownRow;
  // Add Scheduled opens on Upcoming and tomorrow; a Calendar day on that day; neither edits an Entry.
  const opening = editing ? undefined : startOption;
  const openingDate =
    opening?.schedule !== 'upcoming'
      ? (opening?.date ?? openedOn)
      : upcomingDate(opening.date ?? openedOn, openedOn);
  const missing = accountMissing(shownRow, accountsData);
  const start =
    startEntry !== null && storedCurrencyInfo !== null
      ? {
          ...formFromEntry(startEntry, storedCurrencyInfo, categoryList, marks),
          ...(missing ? { accountId: null } : {}),
        }
      : {
          ...initialNewForm({
            today: openingDate,
            defaultAccountId,
            bookId: newEntryBook(defaultAccount, bookList, viewedBookValue),
            ...(opening?.side === undefined ? {} : { mode: opening.side }),
          }),
          ...startCore(
            opening,
            { categories: categoryList, books: bookList },
            startAmountText(opening, amountLookups, currencyOf(defaultAccountId), marks),
          ),
        };
  return { viewedBookValue, startEntry, opening, missing, start };
}
