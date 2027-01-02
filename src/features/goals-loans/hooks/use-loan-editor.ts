import { useFormatting, useOpenedOnToday } from '@/components/domain';
import { useAccounts, useBooks, useCategories, useCategoryHelp, useMainCurrency } from '@/db';
import {
  useArchivedLoans,
  useCreateLoan,
  useLoan,
  useLoans,
  useLoanEditorRows,
  useSaveLoan,
} from '@/db/loans';
import {
  ALL_BOOKS_SCOPE,
  type Account,
  type Book,
  type BookScope,
  type Category,
  currencyChoices,
  isActiveBook,
  keepsStoredPayment,
  viewedBookOf,
  type LoanId,
  parseLoanId,
  pickableBooks,
  sumsOfFirstRow,
  type WaitingInstallment,
} from '@/domain';
import { editorTarget } from '@/shared/hooks/use-editor-target';
import { foldQueryStatus } from '@/shared/lib/load-status';
import { newId } from '@/shared/lib/new-id';
import { useState } from 'react';

import { buildLoan, type LoanEditorData, loanFormErrors, loanLocks } from '../model/loan-editor';
import { withFixed } from '../model/loan-fixed';
import {
  countedChoice,
  earlierValues,
  formFromLoan,
  isLoanFormDirty,
  loanFormCategories,
  newLoanForm,
  openedCategoryIds,
  pinStartRow,
  withLockedStart,
} from '../model/loan-form';
import { EDIT_LOAN_TEXT, NEW_LOAN_TEXT } from '../model/loan-text';
import { loanTax, withTaxToCheck } from '../model/loan-tax';
import { loanSaveRequest } from './loan-save-request';
import { sayLateLoanSave, sayLoanSaveUnchecked } from './say-loan-save';
import { useItemEditor } from './use-item-editor';
import { useLoanArchive } from './use-loan-archive';
import { useLoanDelete } from './use-loan-delete';
import { useLoanFixed } from './use-loan-fixed';
import { useLoanTax } from './use-loan-tax';

const NO_ACCOUNTS: readonly Account[] = [];
const NO_BOOKS: readonly Book[] = [];
const NO_CATEGORIES: readonly Category[] = [];
const NO_WAITING: readonly WaitingInstallment[] = [];

function freshLoanId(): LoanId {
  const id = parseLoanId(newId());
  if (!id.ok) throw new Error('newId gave an id that is not a Loan id');
  return id.value;
}

/** Container for the Loan editor: loads what it checks against, owns the form, creates or saves. */
export function useLoanEditor(
  onClose: () => void,
  options: { editId?: string; scope: BookScope },
): LoanEditorData {
  const { editId, scope } = options;
  const { findCurrency, marks, currencies, settings } = useFormatting();
  const { editing, parsedId } = editorTarget(editId, parseLoanId);
  const mainCurrency = useMainCurrency();
  const categories = useCategories();
  const accounts = useAccounts();
  const books = useBooks();
  const open = useLoans(ALL_BOOKS_SCOPE);
  const archived = useArchivedLoans(ALL_BOOKS_SCOPE);
  const create = useCreateLoan();
  const { today } = useOpenedOnToday();
  const helpRead = useCategoryHelp(today);
  const [freshId] = useState(freshLoanId);
  const [payEachLeft, setPayEachLeft] = useState(false);
  const id = parsedId?.ok === true ? parsedId.value : freshId;
  const query = useLoan(id);
  const rowsQuery = useLoanEditorRows(id);

  // The form speaks of the row that is first now, also when the start row is deleted.
  const firstRow = rowsQuery.data?.first ?? null;
  const sums = query.data ? sumsOfFirstRow(query.data, firstRow) : null;
  const stored = sums?.loan ?? null;
  const loadFailed =
    editing && (parsedId?.ok !== true || query.isError || (query.isSuccess && sums === null));

  const startCurrency = stored?.currency ?? mainCurrency.data ?? null;
  const startInfo = startCurrency === null ? null : findCurrency(startCurrency);
  const allBooks = books.data ?? NO_BOOKS;
  const activeBooks = allBooks.filter(isActiveBook);
  // A new Loan goes in the Book being viewed, else the default one.
  const defaultBook =
    activeBooks.find((book) => book.id === viewedBookOf(scope, allBooks)?.id) ??
    activeBooks.find((book) => book.isDefault) ??
    activeBooks[0];
  const startOn = rowsQuery.data?.startOn ?? today;
  const start =
    stored !== null && startInfo !== null
      ? formFromLoan(stored, startOn, startInfo, marks)
      : newLoanForm({ currency: startCurrency, bookId: defaultBook?.id ?? null, today });
  const fixed = useLoanFixed(query, rowsQuery, accounts.data ?? NO_ACCOUNTS);
  const counted = (typed: typeof start) => withFixed(typed, fixed, start);
  const tax = useLoanTax(rowsQuery.data?.first ?? null, startInfo, marks);
  const editor = useItemEditor({
    start,
    isDirty: (typed, initial) => isLoanFormDirty(counted(typed), initial, tax.start),
    onClose,
  });
  // What the screen shows and a save writes: a locked field counts as stored.
  const form = counted(editor.form);
  const info = form.currency === null ? null : findCurrency(form.currency);
  // The form stays closed until what it checks against has loaded, so a Save cannot skip a lock.
  const status = foldQueryStatus([
    query,
    rowsQuery,
    accounts,
    books,
    categories,
    mainCurrency,
    open,
    archived,
    ...tax.queries,
    { isError: false, isSuccess: helpRead.ready },
  ]);
  const built = buildLoan(form, {
    stored,
    newId: freshId,
    info,
    marks,
    settings,
    accounts: accounts.data ?? NO_ACCOUNTS,
    books: allBooks,
    sums,
    // Not `startOn`: that one falls back to today, which is not what is saved.
    storedStartOn: rowsQuery.data?.startOn ?? null,
    storedMoreOn: rowsQuery.data?.moreOn ?? null,
    waiting: rowsQuery.data?.waiting ?? NO_WAITING,
    amountFixed: fixed.startGone,
  });
  const { loan, problems } = built;
  const taxed = loanTax({
    pressed: tax.pressed,
    edited: form.tax,
    start: tax.start,
    loan,
    stored,
    row: rowsQuery.data?.first ?? null,
    books: allBooks,
    taxEnabled: tax.taxEnabled,
    info,
    marks,
    tried: tax.tried,
  });
  const invalid = problems.length > 0 || taxed.blocked;
  // After `buildLoan`: a kept edit is told later with the name it was pressed with.
  const pressedName = loan?.name ?? '';
  const save = useSaveLoan(sayLateLoanSave(pressedName), sayLoanSaveUnchecked(pressedName));
  const paymentsMade = sums?.paymentsMade ?? 0;
  // Text that the person did not change shows its error at once: the plan can change under it.
  const quietPayment =
    keepsStoredPayment(built.form) && !payEachLeft && form.payEachText !== start.payEachText;
  const runner = { run: editor.session.run, busy: editor.session.controls.saving };
  const archive = useLoanArchive(runner, stored);
  const remove = useLoanDelete(runner, stored, archive, {
    saved: editor.session.saved,
  });
  const loans = [...(open.data ?? []), ...(archived.data ?? [])].map((row) => row.loan);
  const allCategories = categories.data ?? NO_CATEGORIES;
  const offered = loanFormCategories(allCategories, helpRead.help, built.form, start);

  return {
    title: editing ? EDIT_LOAN_TEXT : NEW_LOAN_TEXT,
    loadFailed,
    status,
    form: built.form,
    errors: loanFormErrors(
      problems,
      editor.touched,
      built.form,
      built.floorText,
      paymentsMade,
      {
        'start-after-more': built.moreText,
        'payment-below-share': built.payEachText,
        'interest-category-required': built.interestCategoryText,
      },
      quietPayment,
    ),
    currency: info,
    currencies: currencyChoices(
      currencies,
      accounts.data ?? NO_ACCOUNTS,
      mainCurrency.data ?? null,
      form.currency,
    ),
    accounts: accounts.data ?? NO_ACCOUNTS,
    // Also the archived Book a saved Loan is in; the picker offers it while it is the pick.
    books: pickableBooks(allBooks, stored?.bookId ?? null),
    categories: allCategories,
    offered,
    openedCategoryIds: openedCategoryIds(start),
    help: helpRead.help,
    counted: countedChoice(built.form, offered),
    suggestions: {
      source: earlierValues(loans, 'source'),
      product: earlierValues(loans, 'product'),
    },
    today,
    locks: loanLocks(stored, paymentsMade > 0, (sums?.otherRows ?? 0) > 0),
    editing: stored !== null,
    startGone: fixed.startGone,
    amountLocked: fixed.amountLocked,
    rowLocked: fixed.rowLocked,
    preview: built.preview,
    paymentHint: built.paymentHint,
    invalid,
    tax: { ...taxed, rates: tax.rates },
    archive,
    remove,
    save: () => {
      if (taxed.blocked) tax.setTried(true);
      editor.save({
        ready: status === 'ready',
        touchFields: ['name', 'amount'],
        // The Loan is checked by `validateLoan` (in `buildLoan`) before any write; a problem blocks it.
        request:
          loan === null || invalid
            ? null
            : loanSaveRequest(
                { loan, startOn: built.startOn, ...(taxed.wished && { tax: taxed.wished }) },
                {
                  isNew: stored === null,
                  create,
                  save,
                  // Undefined: the form still follows the row now first.
                  startRowId:
                    form.startRowId === undefined ? (firstRow?.id ?? null) : form.startRowId,
                },
              ),
      });
    },
    ...editor.shared,
    leavePayEach: () => {
      setPayEachLeft(true);
    },
    change: (patch) => {
      tax.press(patch);
      const checked = withTaxToCheck(form, patch);
      const sent = pinStartRow(form, checked, firstRow?.id ?? null);
      // A locked start that was typed is put right in the raw form too, else it comes back.
      const putBack = withLockedStart(editor.form, fixed.rowLocked, start) !== editor.form;
      editor.shared.change(putBack ? { ...form, ...sent } : sent);
      // An amount the new currency cannot take says so at once.
      const next = counted({ ...form, ...sent });
      if (next.currency !== form.currency && next.amountText.trim() !== '') {
        editor.shared.touch('amount');
      }
    },
  };
}
