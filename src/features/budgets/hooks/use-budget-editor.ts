import { useFormatting, useOpenedOnToday } from '@/components/domain';
import { openedRow } from '@/components/domain/held-rows';
import {
  saveKeys,
  useAccounts,
  useBooks,
  useCategories,
  useMainCurrency,
  useSaveState,
} from '@/db';
import { useBudget, useBudgets } from '@/db/budgets';
import {
  type Account,
  type Book,
  type BookScope,
  type Budget,
  type Category,
  type CategoryKind,
  currencyChoices,
  HOME_BOOK_ID,
  parseBudgetId,
  type TouchedField,
  viewedBookOf,
} from '@/domain';
import { editorTarget } from '@/shared/hooks/use-editor-target';
import { useWaitingSession } from '@/shared/hooks/use-waiting-session';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { useState } from 'react';

import type { BudgetEditorData } from '../model/budget-editor-data';
import {
  buildBudget,
  type BudgetForm,
  formErrors,
  formFromBudget,
  isFormDirty,
  newForm,
  presetPatch,
} from '../model/budget-form';
import { endDateMissing, UNKNOWN_CURRENCY } from '../model/budget-form-checks';
import { type CategoryLists, changesPicks, followUps } from '../model/budget-scope';
import { budgetLimitsPath, EDIT_BUDGET_TEXT, NEW_BUDGET_TEXT } from '../model/budget-text';

import { newBudgetId } from './new-budget-id';
import { useBudgetRuns } from './use-budget-lists';
import { useBudgetSaves } from './use-budget-saves';
import { useCategoryListHelp } from './use-category-list-help';

const NO_BOOKS: readonly Book[] = [];
const NO_ACCOUNTS: readonly Account[] = [];
const NO_CATEGORIES: readonly Category[] = [];

/** Container for the Budget editor: loads what it checks against, owns the form, saves, deletes. */
export function useBudgetEditor(
  onClose: () => void,
  options: { editId?: string; scope: BookScope },
): BudgetEditorData {
  const { editId, scope } = options;
  const { findCurrency, marks, currencies } = useFormatting();
  const { editing, parsedId } = editorTarget(editId, parseBudgetId);
  const budgets = useBudgets();
  const books = useBooks();
  const accounts = useAccounts();
  const categories = useCategories();
  const mainCurrency = useMainCurrency();
  const saves = useBudgetSaves();
  const { today, openedOn } = useOpenedOnToday();
  const runs = useBudgetRuns();
  const [freshId] = useState(newBudgetId);
  const [edits, setEdits] = useState<Partial<BudgetForm>>({});
  // The stored Category lists when the person first changed the picks or the mode.
  const [listsAtPick, setListsAtPick] = useState<CategoryLists | null>(null);
  const [pendingSide, setPendingSide] = useState<CategoryKind | null>(null);
  const [touched, setTouched] = useState<ReadonlySet<TouchedField>>(new Set());

  const stored: Budget | null =
    parsedId?.ok === true
      ? (budgets.data?.find((budget) => budget.id === parsedId.value) ?? null)
      : null;
  const status = foldQueryStatus([budgets, books, accounts, categories, mainCurrency]);
  const loadFailed =
    editing && (parsedId?.ok !== true || budgets.isError || (budgets.isSuccess && stored === null));

  const bookList = books.data ?? NO_BOOKS;
  const accountList = accounts.data ?? NO_ACCOUNTS;
  const categoryList = categories.data ?? NO_CATEGORIES;
  const startCurrency = stored?.currency ?? mainCurrency.data ?? null;
  const startInfo = startCurrency === null ? null : findCurrency(startCurrency);
  const start =
    stored !== null && startInfo !== null
      ? formFromBudget(stored, startInfo, marks)
      : newForm({
          today: openedOn,
          bookId: viewedBookOf(scope, bookList)?.id ?? HOME_BOOK_ID,
          currency: startCurrency ?? UNKNOWN_CURRENCY,
        });
  const form: BudgetForm = { ...start, ...edits };
  const knownCurrency = form.currency === UNKNOWN_CURRENCY ? null : form.currency;
  const info = knownCurrency === null ? null : findCurrency(knownCurrency);
  const dirty = isFormDirty(form, start);
  const session = useWaitingSession(
    onClose,
    dirty,
    useSaveState().unsavedCount,
    openedRow(editId, budgets.refetch),
    { keys: [saveKeys.budget(stored?.id ?? freshId)], edits },
  );
  const detail = useBudget(stored?.id ?? freshId).data;
  const limits = detail?.limitCount ?? 0;
  const listHelp = useCategoryListHelp(
    stored,
    today,
    form.scopeMode !== 'all' && form.kind !== 'manual',
  );

  const built = buildBudget(form, {
    books: bookList,
    accounts: accountList,
    categories: categoryList,
    stored,
    newId: freshId,
    info,
    marks,
  });
  const problems = built.problems;
  const endMissing = endDateMissing(form);
  const lookups = { accounts: accountList, categories: categoryList };

  const apply = (patch: Partial<BudgetForm>) => {
    const changed = { ...patch, ...followUps(form, patch, lookups) };
    if (stored !== null && changesPicks(form, changed)) {
      const { includedCategoryIds, excludedCategoryIds } = stored;
      setListsAtPick((first) => first ?? { includedCategoryIds, excludedCategoryIds });
    }
    setEdits((current) => ({
      ...current,
      ...patch,
      ...followUps({ ...start, ...current }, patch, lookups),
    }));
    // An amount the new currency cannot take says so at once.
    const next = { ...form, ...changed };
    if (next.currency !== form.currency && next.amountText.trim() !== '') touch('amount');
  };

  const touch = (field: TouchedField) => {
    setTouched((current) => new Set(current).add(field));
  };

  const save = () => {
    if (status !== 'ready' || session.submitting.current) return;
    if (built.problems.length > 0 || endMissing) {
      setTouched(new Set<TouchedField>(['name', 'amount']));
      return;
    }
    const { budget } = built;
    if (stored === null) saves.create(session, budget);
    // Against the lists as they were picked from, so a merge since then is put under the picks.
    else saves.update(session, budget, { ...stored, ...listsAtPick });
  };

  const deleteStored = () => {
    if (stored !== null) runs.remove(session.runRemove, stored);
  };

  const toggleArchive = () => {
    if (stored === null) return;
    if (stored.isArchived) runs.restore(session.run, stored);
    else runs.archive(session.run, stored);
  };

  return {
    title: editing ? EDIT_BUDGET_TEXT : NEW_BUDGET_TEXT,
    loadFailed,
    status,
    form,
    errors: formErrors(problems, touched, endMissing),
    currency: info,
    books: bookList,
    accounts: accountList,
    categories: categoryList,
    scopeList: {
      ...listHelp,
      limited: detail?.limits.map((limit) => limit.categoryId) ?? [],
      openedPicks: start.categoryIds,
    },
    currencies: currencyChoices(currencies, accountList, mainCurrency.data ?? null, knownCurrency),
    editing: stored !== null,
    currencyChanged: stored !== null && form.currency !== stored.currency,
    sideSwitch:
      pendingSide === null
        ? null
        : {
            to: pendingSide,
            limits,
            confirm: () => {
              apply({ side: pendingSide });
              setPendingSide(null);
            },
            keepEditing: () => {
              setPendingSide(null);
            },
          },
    limitsLink: stored === null ? null : { to: budgetLimitsPath(stored.id), count: limits },
    archive: {
      visible: stored !== null,
      archived: stored?.isArchived === true,
      run: toggleArchive,
    },
    today,
    invalid: problems.length > 0 || endMissing,
    remove: { visible: stored !== null, run: deleteStored },
    change: (patch) => {
      if (patch.side !== undefined && patch.side !== form.side && limits > 0) {
        setPendingSide(patch.side);
        return;
      }
      apply(patch);
    },
    touch,
    pickPreset: (preset) => {
      setEdits((current) => ({ ...current, ...presetPatch({ ...start, ...current }, preset) }));
    },
    save,
    ...session.shown,
  };
}
