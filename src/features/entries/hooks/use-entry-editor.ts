import { useAutoAddTitles, useBooks, useCategories, useSaveEntry, useSavedTitles } from '@/db';
import { type Entry, parseEntryId } from '@/domain';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { useMemo, useState } from 'react';

import type { EditorSectionFrame } from '../components/sections/section-view';
import type { EntryEditorData, EntryFocusKey } from '../model/entry-editor-data';
import { editorView } from '../model/entry-editor-mode';
import { entryEditorStart } from '../model/entry-editor-start';
import type { EntryForm, FormErrors } from '../model/entry-form';
import { isFormDirty } from '../model/entry-form-edits';
import { startSlices } from '../model/entry-start';
import { editorStatus } from '../model/query-status';
import { loanKindOf } from '../model/sections/loan';
import type { EntryEditorOptions } from './entry-editor-options';
import { buildEntryEditorResult, buildEntrySubmitDeps } from './entry-editor-result';
import { submitEntry } from './entry-submit';
import { createFormActions } from './form-actions';
import { useEntryResolve } from './resolve-flow';
import { useDeleteEntryAction } from './use-delete-action';
import { useEntryActions } from './use-entry-actions';
import { useEntryEditorLookups } from './use-entry-lookups';
import { useOpenedEntry } from './use-held-before';
import { useLoanWait } from './use-saving-session';
import { useSectionWiring } from './use-section-wiring';
import { usePressedPayment, useTaxConvert } from './use-tax-convert';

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
  const { registry, accounts, mainCurrency, primaryAccount, accountList } = lookups;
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
  const { viewedBookValue, startEntry, opening, missing, start } = entryEditorStart({
    editing,
    duplicateSource,
    shownRow,
    storedCurrencyInfo: storedInfo?.ok ? storedInfo.value : null,
    startOption: options.start,
    openedOn: lookups.openedOn,
    accountsData: accounts.data,
    accountList,
    primaryAccountId: primaryAccount.data ?? null,
    accountParam,
    bookList,
    viewedBookScope: scope,
    categoryList,
    marks: lookups.marks,
    amountLookups: lookups,
    currencyOf: lookups.currencyOf,
  });
  const form: EntryForm = { ...start, ...edits };
  const initial: EntryForm = { ...start, ...baseline };
  const wiring = useSectionWiring<EntryFocusKey>({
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
  const { currency, sections, questions, session, dirty, requestFocus } = wiring;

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

  const submitDeps = buildEntrySubmitDeps({
    ready: status === 'ready',
    mode: view.mode,
    form,
    stored,
    entryId,
    categories: categoryList,
    books: bookList,
    viewedBook: viewedBookValue,
    scope,
    rules,
    autoAdd: autoAdd === true,
    lookups,
    saveEntry,
    wiring,
    flow: { setErrors, setEdits, setBaseline, requestFocus, onAddedAnother },
    setEntryId,
  });
  const submit = (addAnother: boolean) => {
    submitEntry(submitDeps, addAnother);
  };
  const resolve = useEntryResolve(submitDeps);

  const actions = useEntryActions({
    source: stored,
    accounts: accountList,
    books: bookList,
    viewedBook: viewedBookValue,
    today: lookups.today,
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
  return buildEntryEditorResult({
    editing,
    duplicateSource,
    loadFailed,
    view,
    status,
    errors,
    missing,
    shownRow,
    help: lookups.help,
    wiring,
    submitDeps,
    loanWait,
    formActions,
    actions,
    resolve,
    deleteEntry,
    taxConvert,
  });
}
