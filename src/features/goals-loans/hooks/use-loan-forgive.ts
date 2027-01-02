import { totalAmountText, useDeviceToday, useFormatting } from '@/components/domain';
import { useCategories, useCategoryHelp, useSaveState } from '@/db';
import { useForgiveLoan, useLoan } from '@/db/loans';
import { formCategories, type LoanId, paymentSide } from '@/domain';
import { LOAN_UNCHECKED_TEXT } from '@/domain/loans/loan-pay-text';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { foldQueryStatus, type LoadStatus } from '@/shared/lib/load-status';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';

import {
  countedCategory,
  forgaveText,
  type ForgiveData,
  type ForgiveForm,
  forgiveView,
  newForgiveForm,
} from '../model/forgive-form';
import {
  FORGIVE_EARLIER_NOT_SAVED_TEXT,
  forgiveNotDoneText,
  forgiveRefusedText,
} from '../model/loan-action-refused';
import { LOAN_ACTION_FAILED_TEXT } from '../model/loan-action-text';
import { sayLate, sayNotDone } from './say-not-done';
import { useLoanUndoToast } from './use-loan-undo';

/** Container for the Forgive remaining dialog: reads the Loan, owns the form, writes one forgiveness. */
export function useLoanForgive(loanId: LoanId, onClose: () => void): ForgiveData {
  const loan = useLoan(loanId);
  const categories = useCategories();
  const write = useForgiveLoan(sayLate(forgiveNotDoneText, FORGIVE_EARLIER_NOT_SAVED_TEXT));
  const announce = useLoanUndoToast();
  const { findCurrency, settings } = useFormatting();
  const today = useDeviceToday();
  const helpRead = useCategoryHelp(today);
  const session = useEditorSession(onClose, false);
  const [form, setForm] = useState<ForgiveForm>(newForgiveForm);
  const { kept, keep } = useKeptSave();
  const { unsavedCount } = useSaveState();
  const [error, setError] = useState<string | null>(null);

  const stored = loan.data ?? null;
  const base = foldQueryStatus([loan, categories]);
  const missing = base === 'ready' && stored === null;
  const status: LoadStatus = missing ? 'error' : base;
  const view =
    status === 'ready' && stored !== null
      ? forgiveView(form, {
          loan: stored.loan,
          amountText: totalAmountText(stored.remaining, findCurrency(stored.loan.currency), {
            settings,
          }),
          settled: stored.settled,
          categories: formCategories(categories.data ?? [], helpRead.help, [form.categoryId]),
        })
      : null;

  const submit = () => {
    if (kept || stored === null || view === null) return;
    if (!view.canSubmit || session.submitting.current) return;
    const left = stored.remaining;
    const seen = paymentSide(stored.loan);
    const amountText = view.amountText;
    setError(null);
    /** Closes the dialog, which cannot show it: the Loan is gone, or may be forgiven already. */
    const closeAndSay = (text: string) => {
      onClose();
      guardSecondPress();
      sayNotDone(text);
    };
    session.run(
      () =>
        write.mutateAsync({
          loanId,
          seen,
          date: today,
          categoryId: countedCategory(form, view),
          left,
        }),
      (result) => {
        if (result.kind === 'refused') {
          const text = forgiveRefusedText(result.reason);
          if (result.reason === 'gone') closeAndSay(text);
          else setError(text);
          return;
        }
        onClose();
        guardSecondPress();
        announce(forgaveText(amountText), loanId, result.undo);
      },
      (failure) => {
        // A change the Save Tracker kept is retried and reported by the save banner; the dialog
        // stays open and quiet, as the Goal and Loan amount dialogs do.
        if (failure instanceof UncheckedSaveError) closeAndSay(LOAN_UNCHECKED_TEXT);
        else if (!keep(failure, onClose)) setError(LOAN_ACTION_FAILED_TEXT);
      },
      { close: 'stay-open' },
    );
  };

  return {
    status,
    discard: session.controls.discard,
    loadFailed: status === 'error',
    form,
    view,
    categories: categories.data ?? [],
    help: helpRead.help,
    saving: session.controls.saving,
    kept,
    unsavedCount,
    error,
    change: (patch) => {
      setForm((now) => ({ ...now, ...patch }));
    },
    submit,
    cancel: session.controls.cancel,
  };
}
