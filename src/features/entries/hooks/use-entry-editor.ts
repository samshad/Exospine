import { useAutoAddTitles, useBooks, useCategories, useSaveEntry, useSavedTitles } from '@/db';
import {
  accountForNewEntry,
  accountMissing,
  copyTargets,
  defaultCopyTarget,
  type Entry,
  newEntryBook,
  parseEntryId,
  upcomingDate,
  viewedBookOf,
} from '@/domain';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { useMemo, useState } from 'react';

import type { EditorSectionFrame } from '../components/sections/section-view';
import type { EntryEditorData, EntryFocusKey } from '../model/entry-editor-data';
import { startAmountText, startCore, startSlices } from '../model/entry-start';
import {
  type EntryForm,
  type FormErrors,
  formFromEntry,
  initialNewForm,
} from '../model/entry-form';
import { isFormDirty, openStoredAccount } from '../model/entry-form-edits';
import { editorView } from '../model/entry-editor-mode';
import { loanKindOf } from '../model/sections/loan';
import type { EntryEditorOptions } from './entry-editor-options';
import { submitEntry } from './entry-submit';
import { type EntrySubmitDeps, useEntryResolve } from './resolve-flow';
import { useDeleteEntryAction } from './use-delete-action';
import { useEntryActions } from './use-entry-actions';
import { useEntryEditorLookups } from './use-entry-lookups';
import { useOpenedEntry } from './use-held-before';
import { useLoanWait } from './use-saving-session';
import { useSectionWiring } from './use-section-wiring';
import { usePressedPayment, useTaxConvert } from './use-tax-convert';
import { createFormActions } from './form-actions';
import { titleSuggestions } from '../model/title-suggestions';
import { editorStatus } from '../model/query-status';

/** Container for the Entry editor: loads lists, owns the form, saves, then closes. */
export function useEntryEditor(options: EntryEditorOptions): {
  data: EntryEditorData;
  frame: EditorSectionFrame;
} {
  const { onClose, onAddedAnother, entryId: editId, accountParam, viewedBook: scope } = options;
  const editing = editId !== undefined;
  // Set by Duplicate: the editor then holds a new, unsaved Entry made from the saved one.
  const [duplicateSource, setDuplicateSource] = useState<Entry | null>(null);
  const parsedEditId = editing ? parseEntryId(editId) : null;
  const storedId = parsedEditId?.ok ? parsedEditId.value : null;
  const { query: storedQuery, loaded } = useOpenedEntry(storedId);
  const { stored, shownRow, convert } = usePressedPayment(duplicateSource ? null : loaded);
  const lookups = useEntryEditorLookups(loaded?.currency);
  const { registry, marks, accounts, mainCurrency, primaryAccount } = lookups;
  const { accountList, lookup, optionalInfo, today, openedOn } = lookups;
  const categories = useCategories();
  const books = useBooks();
  const categoryList = useMemo(() => categories.data ?? [], [categories.data]);
  const bookList = useMemo(() => books.data ?? [], [books.data]);
  const storedInfo = loaded === null ? null : registry.find(loaded.currency);
  // An Entry in a currency this app does not know cannot be shown honestly, so it is not opened.
  const loadFailed =
    editing &&
    (!parsedEditId?.ok ||
      storedQuery.isError ||
      (storedQuery.isSuccess && (loaded === null || !storedInfo?.ok)));
  const { data: savedTitles } = useSavedTitles();
  const { data: autoAdd } = useAutoAddTitles();
  const saveEntry = useSaveEntry();
  const [entryId, setEntryId] = useState(() => newId());
  const [edits, setEdits] = useState<Partial<EntryForm>>(options.carry?.core ?? {});
  // Where the editor started or was last reset to; the discard prompt compares to it.
  const [baseline, setBaseline] = useState<Partial<EntryForm>>({});
  const [errors, setErrors] = useState<FormErrors>({});

  const rules = useMemo(() => savedTitles ?? [], [savedTitles]);
  const viewedBookValue = viewedBookOf(scope, bookList);
  const primaryId = primaryAccount.data ?? null;
  const defaultAccountId = accountForNewEntry(accountList, primaryId, accountParam ?? null);
  const defaultAccount = accountList.find((account) => account.id === defaultAccountId);
  const startEntry = duplicateSource ?? shownRow;
  // Add Scheduled opens on Upcoming and tomorrow; a Calendar day on that day; neither edits an Entry.
  const opening = editing ? undefined : options.start;
  const openingDate =
    opening?.schedule !== 'upcoming'
      ? (opening?.date ?? openedOn)
      : upcomingDate(opening.date ?? openedOn, openedOn);
  const missing = accountMissing(shownRow, accounts.data);
  const start =
    startEntry !== null && storedInfo?.ok
      ? {
          ...formFromEntry(startEntry, storedInfo.value, categoryList, marks),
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
            startAmountText(opening, lookups, lookups.currencyOf(defaultAccountId), marks),
          ),
        };
  const form: EntryForm = { ...start, ...edits };
  const initial: EntryForm = { ...start, ...baseline };
  const { currency, sections, questions, session, dirty, focusRequest, requestFocus } =
    useSectionWiring<EntryFocusKey>({
      form: 'entry',
      startEntry,
      carry: options.carry?.slices ?? null,
      seed: startSlices(opening),
      lookups,
      currency: lookups.currencyOf(form.accountId),
      accountList,
      unpicked: form.accountId === null,
      onClose,
      coreDirty: isFormDirty(form, initial),
      opened: { ids: storedId === null ? [] : [storedId], readAgain: storedQuery.refetch },
      isCopy: duplicateSource !== null,
    });

  const loanWait = useLoanWait(sections.slices.loan, session);
  const taxConvert = useTaxConvert({
    ...convert,
    accounts: accountList,
    categories: categoryList,
    books: bookList,
    filings: lookups.filed.filings,
    session,
    dirty,
    onConverting: options.onConverting ?? (() => undefined),
  });

  const opened = editing ? storedQuery : primaryAccount;
  const own = [accounts, categories, books, mainCurrency, opened, lookups.helpQuery];
  // A Goal from the address is judged by its currency: no save before it is read.
  const queries = [...own, ...lookups.taxQueries, ...lookups.goalQueriesFor(opening?.goal)];
  const status = editorStatus(foldQueryStatus(queries), currency !== null);

  // A Loan link (or a saved loan row) fixes the kind text and narrows what the person can change.
  const view = editorView(taxConvert.row, accountList, undefined, loanKindOf(sections.slices.loan));
  const formActions = createFormActions({
    form,
    setEdits,
    setErrors,
    categories: categoryList,
    accounts: accountList,
    books: bookList,
    viewedBook: viewedBookValue,
    stored,
    copy: duplicateSource,
    rules,
    originalDate: view.originalDate,
    locked: session.locked,
    react: sections.react,
  });

  const submitDeps: EntrySubmitDeps = {
    ready: status === 'ready',
    mode: view.mode,
    openedOn,
    today,
    form,
    stored,
    entryId,
    currency,
    accounts: accountList,
    categories: categoryList,
    budgets: lookups.budgets,
    loans: lookups.loans,
    books: bookList,
    viewedBook: viewedBookValue,
    scope,
    rules,
    autoAdd: autoAdd === true,
    marks,
    lookup,
    optionalInfo,
    saveEntry,
    session,
    sections,
    questions,
    flow: { setErrors, setEdits, setBaseline, requestFocus, onAddedAnother },
    setEntryId,
  };
  const submit = (addAnother: boolean) => {
    submitEntry(submitDeps, addAnother);
  };
  const resolve = useEntryResolve(submitDeps);

  const actions = useEntryActions({
    source: stored,
    accounts: accountList,
    books: bookList,
    viewedBook: viewedBookValue,
    today,
    session,
    submit,
    onDuplicate: (copy) => {
      setDuplicateSource(copy);
      setEntryId(copy.id);
      setEdits({});
      setBaseline({});
      setErrors({});
      sections.restart(copy);
      requestFocus('amount');
    },
  });
  const deleteEntry = useDeleteEntryAction(session.run, stored, categoryList, questions.askFiled);
  const targets = shownRow === null ? [] : copyTargets(shownRow, accountList);

  const data: EntryEditorData = {
    mode: editing && duplicateSource === null ? 'edit' : 'new',
    loadFailed,
    view,
    status,
    form,
    slices: sections.slices,
    errors,
    notices: sections.notices,
    chips: sections.chips({ form: 'entry', core: form }),
    ...session.shown,
    ...loanWait,
    dirty,
    copyTargets: targets,
    defaultCopyTarget: defaultCopyTarget(targets),
    // The Account an Entry already sits on stays choosable even once closed (02 §4.4).
    accounts: openStoredAccount(accountList, shownRow),
    categories: categoryList,
    help: lookups.help,
    books: bookList,
    canUseOriginalDate: stored !== null,
    accountMissing: missing,
    currency,
    accountCurrency: stored?.currency,
    today,
    focusRequest,
    ...formActions,
    titleSuggestions: titleSuggestions(form.title, form.mode, rules, categoryList),
    save: () => {
      submit(false);
    },
    ...actions,
    delete: deleteEntry,
    taxConvert,
  };
  const frame: EditorSectionFrame = {
    sections: sections.shown({ form: 'entry', core: form }, view, {
      setDate: (date) => {
        formActions.change({ occurredOn: date });
      },
      resolve,
      clearCategory: () => {
        formActions.change({ categoryId: null, subcategoryId: null });
      },
    }),
    question: questions.dialog,
  };
  return { data, frame };
}
