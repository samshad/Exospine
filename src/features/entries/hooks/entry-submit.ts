import { newEntryId, type useSaveEntry } from '@/db';
import {
  type Budget,
  type Category,
  type CivilDate,
  type CurrencyCode,
  type CurrencyInfo,
  type EditorMode,
  ENTRY_TAX_FIELDS,
  type Entry,
  finishScheduledSave,
  isDoneSchedule,
  isLoanKind,
  ok,
  parseEntryId,
  type Result,
  type SavedTitle,
  utcMillis,
} from '@/domain';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';

import { buildCorrectionFromForm } from '../model/entry-correction';
import { buildEntryFromForm, type EntryForm, type FormErrors } from '../model/entry-form';
import { afterSaveAndAddAnother } from '../model/entry-form-edits';
import { learnFromEntry } from '../model/entry-learning';
import { filedRowsOfSave } from '../model/filed-question';
import type { EntryFocusKey } from '../model/entry-editor-data';
import type { SectionLoan } from '../model/sections/section-model';
import { loanWriteRefusalText } from '../model/sections/loan-refusal';
import { entrySavedText } from '../model/entry-saved-text';
import { ENTRY_CORE_FIELDS, editFields } from './edit-fields';
import {
  type CheckStep,
  runSave,
  type SaveFlowState,
  saveSections,
  type SubmitBase,
} from './save-flow';

/** A new id for each next occurrence a Save may make. */
export const freshEntryIds = (count: number) => Array.from({ length: count }, () => newEntryId());

type SubmitDeps = SubmitBase & {
  mode: EditorMode;
  /** The day the editor opened on: a dated-ahead Save waits, one dated today or earlier is paid. */
  openedOn: CivilDate;
  /** The live day: a correction's date is checked against it, so midnight does not refuse it. */
  today: CivilDate;
  form: EntryForm;
  entryId: string;
  categories: readonly Category[];
  /** Every Budget, once loaded: the link check of `validateStandardEntry` runs only with it. */
  budgets?: readonly Budget[] | undefined;
  /** Every Loan, once loaded: a loan row's Category is checked against its Loan's start mode. */
  loans?: readonly SectionLoan[] | undefined;
  rules: readonly SavedTitle[];
  autoAdd: boolean;
  optionalInfo: (code: CurrencyCode) => CurrencyInfo | undefined;
  saveEntry: ReturnType<typeof useSaveEntry>;
  flow: SaveFlowState<EntryForm, EntryFocusKey>;
  setEntryId: (id: string) => void;
};

/** Where Save and Mark paid move focus for each failed core field of an Entry. */
export const ENTRY_FOCUS_ORDER: CheckStep<never, EntryFocusKey>['focusOrder'] = [
  ['amount', 'amount', 3],
  ['date', 'date', 5],
  ['account', 'account', 7],
  ['category', 'category', 8],
  ['book', 'book', 10],
];

/** Builds the Entry as the form holds it; null stops silently (an id that cannot be parsed). */
export function buildEntryRow(
  deps: Pick<
    SubmitDeps,
    | 'accounts'
    | 'categories'
    | 'budgets'
    | 'loans'
    | 'books'
    | 'viewedBook'
    | 'marks'
    | 'currency'
    | 'lookup'
    | 'form'
    | 'stored'
  > & { entryId: string },
  patch: Partial<Entry>,
  now: ReturnType<typeof utcMillis>,
): Result<Entry, FormErrors> | null {
  const { stored, currency } = deps;
  const id = parseEntryId(stored?.id ?? deps.entryId);
  if (!id.ok || currency === null) return null;
  return buildEntryFromForm(
    deps.form,
    {
      accounts: deps.accounts,
      categories: deps.categories,
      ...(deps.budgets === undefined ? {} : { budgets: deps.budgets }),
      ...(deps.loans === undefined ? {} : { loans: deps.loans.map((one) => one.loan) }),
      books: deps.books,
      viewedBook: deps.viewedBook,
      fallbackCurrency: currency,
      currencyOf: (account) => deps.lookup(account) ?? currency,
      id: id.value,
      now,
      stored,
      marks: deps.marks,
    },
    patch,
  );
}

/** Builds the Entry to save from the form (or the Balance Correction edit), then saves it. */
export function submitEntry(deps: SubmitDeps, addAnother: boolean) {
  const { form, stored, currency } = deps;
  runSave(deps.session, deps.flow, {
    // A Closed Account's Entry is read-only history: there is nothing to save.
    ready: deps.ready && currency !== null && deps.mode !== 'closed',
    build: (patch) => {
      const now = utcMillis(deviceNow());
      const built =
        deps.mode === 'balance-correction' && stored !== null
          ? currency === null
            ? null
            : buildCorrectionFromForm(form, stored, now, patch, deps.today)
          : buildEntryRow(deps, patch, now);
      if (built === null) return null;
      if (!built.ok) return built;
      // A Repeating or Subscription Entry dated today or earlier stays paid and makes its next one (Q8).
      const finished = finishScheduledSave([built.value], {
        isNew: stored === null,
        today: deps.openedOn,
        nextIds: freshEntryIds(1),
        nextGroup: null,
        now,
        storedWasDoneSchedule: isDoneSchedule(stored),
      });
      const [entry] = finished.rows;
      return entry === undefined
        ? null
        : ok({ entry, next: finished.next, extra: finished.extraFields });
    },
    focusOrder: ENTRY_FOCUS_ORDER,
    refusedText: loanWriteRefusalText,
    sections: saveSections(deps.sections, deps.questions, { form: 'entry', core: form }, stored),
    filed: ({ entry, next }) => filedRowsOfSave(stored, entry, next),
    changes: stored === null ? [] : [stored.id],
    takes: ({ entry }) =>
      deps.sections.writes(entry, stored).find((one) => one.type === 'loan-pay')?.loanId ?? null,
    write: ({ entry, next, extra }) =>
      deps.saveEntry.mutateAsync({
        entry,
        next,
        writes: deps.sections.writes(entry, stored),
        ...(stored === null
          ? { isNew: true }
          : {
              isNew: false,
              seen: stored.updatedAt,
              fields: editFields(
                ENTRY_CORE_FIELDS,
                deps.sections.fields,
                extra,
                isLoanKind(entry.kind) ? ENTRY_TAX_FIELDS : [],
              ),
            }),
        learned:
          deps.mode === 'balance-correction'
            ? null
            : learnFromEntry({
                entry,
                stored,
                autoAdd: deps.autoAdd,
                rules: deps.rules,
                categories: deps.categories,
                newId: newId(),
              }),
      }),
    another: addAnother
      ? {
          fresh: afterSaveAndAddAnother(form),
          reset: () => {
            deps.setEntryId(newId());
            deps.sections.next();
          },
        }
      : null,
    closedText: ({ entry }) => entrySavedText(entry.bookId, deps.scope, deps.books),
  });
}
