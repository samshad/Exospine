import { useBooks, useSaveTransfer, useTransferHalves } from '@/db';
import {
  type AccountId,
  type BookScope,
  type Entry,
  fromFirst,
  otherHalf,
  type TransferDraft,
  viewedBookOf,
} from '@/domain';
import { useMemo, useState } from 'react';

import { deviceNowMinutes } from '@/shared/lib/device-clock';
import { foldQueryStatus } from '@/shared/lib/load-status';
import type { EditorSectionFrame } from '../components/sections/section-view';
import type { FormErrors } from '../model/entry-form';
import { editorView } from '../model/entry-editor-mode';
import { editorStatus } from '../model/query-status';
import {
  type TransferEditorData,
  clearTransferErrors,
  transferEditorMode,
  type TransferFocusKey,
} from '../model/transfer-editor-data';
import { transferBooks } from '../model/transfer-books';
import { entryCarryFromTransfer, isTransferDirty, type TransferForm } from '../model/transfer-form';
import { entryCarryFromConvert } from '../model/transfer-convert';
import { carrySlices, type EntryCarry, type TransferCarry } from '../model/sections/section-carry';
import { startAmountCurrency, startSlices, type TransferPrefill } from '../model/entry-start';
import {
  toAfterFrom,
  transferPickers,
  transferStartForm,
  withTransferPrefill,
} from '../model/transfer-start';
import { EDITOR_SECTIONS } from './sections/registry';
import { useOpenedRow } from './use-held-before';
import { useDeleteTransferAction } from './use-delete-action';
import { useEntryLookups } from './use-entry-lookups';
import { type TransferSubmitDeps, useTransferResolve } from './resolve-flow';
import { useSectionWiring } from './use-section-wiring';
import { duplicateDraft, freshTransferIds, submitTransfer } from './transfer-submit';

export interface TransferEditorOptions extends Pick<TransferSubmitDeps['flow'], 'onAddedAnother'> {
  onClose: () => void;
  viewedBook: BookScope;
  /** A saved Transfer's half to edit; leave out for a new Transfer. */
  half?: Entry;
  /** An open Standard Entry to turn into a Transfer; leave out otherwise. */
  convertFrom?: Entry;
  /** An Account id from the address, preselected as From when it names an open Account. */
  fromParam?: string;
  /** A new Transfer's To Account, amount and Goal from the address (a Goal link); opens unedited. */
  prefill?: TransferPrefill;
  /** Fields and sections carried over from the Entry form the person switched from. */
  seed?: TransferCarry;
  /** A saved Transfer to start a new one from (Duplicate); leave out otherwise. */
  duplicateOf?: TransferDraft;
  /** Asks the route to reopen this saved Transfer's half as a new, prefilled Transfer. */
  onDuplicate?: (draft: TransferDraft) => void;
  /** Switches the new Entry back to Expense or Income. */
  onLeave: (carry: EntryCarry) => void;
}

/** Container for the new-Transfer editor: loads lists, owns the form, saves both halves, then closes. */
export function useTransferEditor(options: TransferEditorOptions): {
  data: TransferEditorData;
  frame: EditorSectionFrame;
} {
  const lookups = useEntryLookups(undefined);
  const { registry, marks, accounts, mainCurrency, primaryAccount, accountList, today, openedOn } =
    lookups;
  const { viewedBook: scope, fromParam, seed, prefill, half, convertFrom, duplicateOf } = options;
  const books = useBooks();
  const saveTransfer = useSaveTransfer();
  const group = half?.transferGroup ?? null;
  const halvesQuery = useTransferHalves(group);
  const opened = useOpenedRow(half, halvesQuery.refetch);
  const [ids, setIds] = useState(freshTransferIds);
  // jscpd:ignore-start -- Editor form state, like the Entry editor (#219: toast texts and form logic stay in each editor)
  const [edits, setEdits] = useState<Partial<TransferForm>>(seed?.core ?? {});
  // Where the editor started or was last reset to; the discard prompt compares to it.
  const [baseline, setBaseline] = useState<Partial<TransferForm>>({});
  const [errors, setErrors] = useState<FormErrors>({});
  // jscpd:ignore-end
  const bookList = useMemo(() => books.data ?? [], [books.data]);
  const viewedBookValue = viewedBookOf(scope, bookList);

  // The other half of a saved Transfer: null when it is missing or points the same way.
  const pair = half === undefined ? undefined : otherHalf(half, halvesQuery.data ?? []);
  const storedHalves = half === undefined || !pair ? null : fromFirst(half, pair);
  const view = editorView(half ?? null, accountList, pair);
  const locked = half !== undefined && view.editable.size === 0;

  const knownCurrency = (half ?? convertFrom)?.currency ?? duplicateOf?.amount.currency;
  const halfInfo = knownCurrency === undefined ? null : registry.find(knownCurrency);
  const startForm = transferStartForm({
    duplicateOf,
    convertFrom,
    half,
    pair: pair ?? null,
    info: halfInfo?.ok ? halfInfo.value : undefined,
    marks,
    openedOn,
    accounts: accountList,
    primaryId: primaryAccount.data ?? null,
    fromParam,
  });
  const start = withTransferPrefill(
    startForm,
    prefill,
    accountList,
    fromParam !== undefined,
    (fromId) => startAmountCurrency(prefill?.goal, lookups, lookups.currencyOf(fromId)),
    marks,
  );
  const form: TransferForm = { ...start, ...edits };
  const from = accountList.find((account) => account.id === form.fromId);
  const to = accountList.find((account) => account.id === form.toId);
  // A saved Transfer or converted Entry is in its own currency.
  const ownCurrency =
    halfInfo === null ? lookups.currencyOf(from?.id ?? null) : halfInfo.ok ? halfInfo.value : null;
  const { currency, sections, questions, session, dirty, focusRequest, requestFocus } =
    useSectionWiring<TransferFocusKey>({
      form: 'transfer',
      // A Duplicate starts its sections from the copy, so it keeps the Schedule (P1).
      startEntry: duplicateOf?.copy ?? half ?? convertFrom ?? null,
      carry: seed?.slices ?? null,
      seed: startSlices(prefill),
      lookups,
      currency: ownCurrency,
      accountList,
      unpicked: from === undefined,
      onClose: options.onClose,
      coreDirty: isTransferDirty(form, { ...start, ...baseline }),
      opened,
      isCopy: duplicateOf !== undefined,
      attachmentEntryIds: (storedHalves ?? (half ? [half] : convertFrom ? [convertFrom] : [])).map(
        (row) => row.id,
      ),
    });
  const extraQuery = group === null ? primaryAccount : halvesQuery;
  const queries = [accounts, books, mainCurrency, extraQuery, ...lookups.filedFor(convertFrom)];
  // A Goal from the address is judged by its currency: no save before it is read.
  const goalQueries = lookups.goalQueriesFor(prefill?.goal);
  const loaded = opened.failed ? 'error' : foldQueryStatus([...queries, ...goalQueries]);
  const status = editorStatus(loaded, currency !== null);
  const { from: fromBook, to: toBook } = transferBooks(form, {
    accounts: accountList,
    books: bookList,
    viewedBook: viewedBookValue,
    halves: storedHalves,
  });

  const { fromOptions, targets } = transferPickers({
    convertFrom,
    half,
    locked,
    from,
    to,
    accounts: accountList,
  });

  const change = (patch: Partial<TransferForm>) => {
    if (session.locked()) return;
    setEdits((current) => ({ ...current, ...patch }));
    sections.react(
      { form: 'transfer', core: form },
      { form: 'transfer', core: { ...form, ...patch } },
    );
    setErrors((current) => clearTransferErrors(current, patch));
  };
  const changeFrom = (accountId: AccountId) => {
    change({ fromId: accountId, toId: toAfterFrom(accountId, form.toId, accountList) });
  };
  const submitDeps: TransferSubmitDeps = {
    openedOn,
    ready: status === 'ready' && !locked && (half === undefined || storedHalves !== null),
    form,
    ids,
    halves: storedHalves,
    convert: convertFrom ?? null,
    currency,
    accounts: accountList,
    books: bookList,
    viewedBook: viewedBookValue,
    scope,
    marks,
    lookup: lookups.lookup,
    saveTransfer,
    session,
    sections,
    questions,
    stored: half ?? convertFrom ?? null,
    flow: {
      setErrors,
      setEdits,
      setBaseline,
      requestFocus,
      onAddedAnother: options.onAddedAnother,
    },
    setIds,
  };
  const submit = (addAnother: boolean) => {
    submitTransfer(submitDeps, addAnother);
  };

  // Until the halves have loaded, a lone half only looks missing: Delete waits for them.
  const deleteTransfer = useDeleteTransferAction(
    session.run,
    status !== 'ready' ? null : (storedHalves ?? (half === undefined ? null : [half])),
    accountList,
  );

  const data: TransferEditorData = {
    mode: transferEditorMode({ convertFrom, duplicateOf, half }),
    status,
    view,
    form,
    errors,
    notices: sections.notices,
    chips: sections.chips({ form: 'transfer', core: form }),
    ...session.shown,
    accounts: fromOptions,
    targets,
    books: bookList,
    fromBook,
    toBook,
    showBooks: half === undefined || storedHalves !== null,
    currency,
    today,
    focusRequest,
    change,
    changeFrom,
    editTime: () => {
      change({ timeOfDay: deviceNowMinutes() * 60 });
    },
    switchMode: (mode) => {
      if (session.locked()) return;
      const shared = { accounts: accountList, books: bookList, viewedBook: viewedBookValue };
      options.onLeave({
        core:
          convertFrom === undefined
            ? entryCarryFromTransfer(form, mode, shared)
            : entryCarryFromConvert(form, mode),
        slices: carrySlices(sections.slices, EDITOR_SECTIONS),
      });
    },
    save: () => {
      submit(false);
    },
    dirty,
    duplicate: () => {
      if (session.locked() || storedHalves === null || !options.onDuplicate) return;
      const draft = duplicateDraft(storedHalves, accountList, today);
      if (draft !== null) options.onDuplicate(draft);
    },
    saveAndAddAnother: () => {
      submit(true);
    },
    delete: deleteTransfer,
  };
  const frame: EditorSectionFrame = {
    sections: sections.shown({ form: 'transfer', core: form }, view, {
      setDate: (date) => {
        change({ occurredOn: date });
      },
      resolve: useTransferResolve(submitDeps),
    }),
    question: questions.dialog,
  };
  return { data, frame };
}
