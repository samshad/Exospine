import type { useSaveEntry } from '@/db';
import {
  type Book,
  type BookScope,
  type Category,
  type CategoryHelp,
  copyTargets,
  defaultCopyTarget,
  type Entry,
  type SavedTitle,
} from '@/domain';
import type { LoadStatus } from '@/shared/lib/load-status';

import type { EditorSectionFrame } from '../components/sections/section-view';
import type { EntryEditorData, EntryFocusKey } from '../model/entry-editor-data';
import type { EditorView } from '../model/entry-editor-mode';
import type { EntryForm, FormErrors } from '../model/entry-form';
import { openStoredAccount } from '../model/entry-form-edits';
import type { TaxConvert } from '../model/tax-convert';
import { titleSuggestions } from '../model/title-suggestions';
import { submitEntry } from './entry-submit';
import type { createFormActions } from './form-actions';
import type { EntrySubmitDeps, useEntryResolve } from './resolve-flow';
import type { useEntryActions } from './use-entry-actions';
import type { useEntryEditorLookups } from './use-entry-lookups';
import type { useLoanWait } from './use-saving-session';
import type { useSectionWiring } from './use-section-wiring';

type EntryLookups = ReturnType<typeof useEntryEditorLookups>;
type EntryWiring = ReturnType<typeof useSectionWiring<EntryFocusKey>>;

export interface EntrySubmitDepsInput {
  ready: boolean;
  mode: EditorView['mode'];
  form: EntryForm;
  stored: Entry | null;
  entryId: string;
  categories: readonly Category[];
  books: readonly Book[];
  viewedBook: Book | undefined;
  scope: BookScope;
  rules: readonly SavedTitle[];
  autoAdd: boolean;
  lookups: EntryLookups;
  saveEntry: ReturnType<typeof useSaveEntry>;
  wiring: EntryWiring;
  flow: EntrySubmitDeps['flow'];
  setEntryId: EntrySubmitDeps['setEntryId'];
}

/** Assembles `EntrySubmitDeps` from hook state, lookups, and section wiring. */
export function buildEntrySubmitDeps(input: EntrySubmitDepsInput): EntrySubmitDeps {
  const { lookups, wiring } = input;
  return {
    ready: input.ready,
    mode: input.mode,
    openedOn: lookups.openedOn,
    today: lookups.today,
    form: input.form,
    stored: input.stored,
    entryId: input.entryId,
    currency: wiring.currency,
    accounts: lookups.accountList,
    categories: input.categories,
    budgets: lookups.budgets,
    loans: lookups.loans,
    books: input.books,
    viewedBook: input.viewedBook,
    scope: input.scope,
    rules: input.rules,
    autoAdd: input.autoAdd,
    marks: lookups.marks,
    lookup: lookups.lookup,
    optionalInfo: lookups.optionalInfo,
    saveEntry: input.saveEntry,
    session: wiring.session,
    sections: wiring.sections,
    questions: wiring.questions,
    flow: input.flow,
    setEntryId: input.setEntryId,
  };
}

export interface EntryEditorResultInput {
  editing: boolean;
  duplicateSource: Entry | null;
  loadFailed: boolean;
  view: EditorView;
  status: LoadStatus;
  errors: FormErrors;
  missing: boolean;
  shownRow: Entry | null;
  help: CategoryHelp;
  wiring: EntryWiring;
  submitDeps: EntrySubmitDeps;
  loanWait: ReturnType<typeof useLoanWait>;
  formActions: ReturnType<typeof createFormActions>;
  actions: ReturnType<typeof useEntryActions>;
  resolve: ReturnType<typeof useEntryResolve>;
  deleteEntry: () => void;
  taxConvert: TaxConvert;
}

/** Assembles the Entry editor ViewModel (`data`) and section frame (`frame`) from hook state. */
export function buildEntryEditorResult(input: EntryEditorResultInput): {
  data: EntryEditorData;
  frame: EditorSectionFrame;
} {
  const {
    editing,
    duplicateSource,
    loadFailed,
    view,
    status,
    errors,
    missing,
    shownRow,
    help,
    wiring,
    submitDeps,
    loanWait,
    formActions,
    actions,
    resolve,
    deleteEntry,
    taxConvert,
  } = input;
  const { dirty, focusRequest } = wiring;
  const {
    form,
    stored,
    accounts: accountList,
    categories: categoryList,
    books: bookList,
    rules,
    today,
    currency,
    sections,
    questions,
    session,
  } = submitDeps;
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
    help,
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
      submitEntry(submitDeps, false);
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
