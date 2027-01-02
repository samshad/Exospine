import { useFormatting, useOpenedOnToday } from '@/components/domain';
import { announceLatePayment } from '@/components/domain/announce-loan-payment';
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { useAccounts, useCategories, useCategoryHelp, useSaveState } from '@/db';
import { type PaymentResult, useLoan, useLoanEditorRows, usePayLoan } from '@/db/loans';
import {
  type AccountId,
  type CategoryId,
  type CivilDate,
  formatAmount,
  formCategories,
  installmentPaid,
  type Loan,
  type MinorUnits,
  NO_CATEGORY_HELP,
  paymentSide,
} from '@/domain';
import { leftText, refusalText } from '@/domain/loans/loan-pay-text';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { foldQueryStatus, type LoadStatus, type QueryFlags } from '@/shared/lib/load-status';
import { DeclinedWriteError, UncheckedSaveError } from '@/shared/lib/retrying-save';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';
import { toast } from 'sonner';

import { type LoanActionMode, loanActionWords } from '../model/loan-action-text';
import {
  type LoanActionData,
  type LoanActionForm,
  loanActionView,
  newLoanActionForm,
} from '../model/loan-payment-form';
import { useLoanUndoToast } from './use-loan-undo';

/**
 * What one dialog writes: the amount in Minor Units, the date, the device's today and the Account
 * (null: none). A payment adds its interest and the Category asked for it (null: none was asked).
 */
export interface LoanActionWrite {
  readonly amount: number;
  readonly date: CivilDate;
  readonly today: CivilDate;
  readonly accountId: AccountId | null;
  readonly interest?: number;
  readonly interestCategoryId?: CategoryId | null;
}

/**
 * The container both Loan amount dialogs share: reads the live Loan, the Accounts and, for a
 * payment, the Categories, owns the form and runs one write. A refused action writes nothing and keeps the dialog open with its
 * reason under the amount; a done one closes it and says so. Until the write is settled, Save is
 * off in every dialog of this action of this Loan, so a second press records nothing twice; once
 * it is saved the dialog that pressed closes, and Save works again. A payment made in Scheduled or
 * in the Entry editor turns it off too. `needs` are further reads the write depends on: Save is off
 * until they have loaded. The interest field opens with `plannedInterest` and follows it until the
 * person types in it. Only a payment passes `helpRead`, the use of Categories: a save would wait
 * for a mounted read of it to run again.
 */
export function useLoanActionDialog(
  mode: LoanActionMode,
  loan: Loan,
  onClose: () => void,
  write: (input: LoanActionWrite) => Promise<PaymentResult>,
  needs: readonly QueryFlags[] = [],
  plannedInterest: MinorUnits | null = null,
  helpRead?: ReturnType<typeof useCategoryHelp>,
): LoanActionData {
  const { findCurrency, marks, settings } = useFormatting();
  const live = useLoan(loan.id);
  const accounts = useAccounts();
  const categories = useCategories();
  const { today, openedOn } = useOpenedOnToday();
  const [edits, setEdits] = useState<Partial<LoanActionForm>>({});
  const [touched, setTouched] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const { keep } = useKeptSave();
  const heldIds = [`${mode}:${loan.id}`] as const;
  const held = useHoldsAny(heldLoanActions, heldIds);
  const { failedSinceIdle, unsavedCount } = useSaveState();
  const session = useEditorSession(onClose, false);
  const announce = useLoanUndoToast();

  const info = findCurrency(loan.currency);
  const words = loanActionWords(mode, loan.direction);
  const current = live.data ?? null;
  // Only a payment asks for a Category, so only it waits for them.
  const asksCategory = mode === 'pay';
  const offeredFrom = asksCategory ? (categories.data ?? []) : [];
  const asked = asksCategory ? [categories] : [];
  const helped = helpRead === undefined ? [] : [{ isError: false, isSuccess: helpRead.ready }];
  const base = foldQueryStatus([live, accounts, ...asked, ...helped, ...needs]);
  // A Loan that no longer exists cannot take an action.
  const status: LoadStatus = base === 'ready' && current === null ? 'error' : base;
  const help = helpRead?.help ?? NO_CATEGORY_HELP;
  const opening = newLoanActionForm(
    loan,
    accounts.data ?? [],
    openedOn,
    plannedInterest === null ? '' : formatAmount(plannedInterest, info, marks),
  );
  // The opening Account is fixed once the Accounts load: one that closes later stays chosen (and
  // is refused), never swapped silently for No account.
  if (accounts.data !== undefined && edits.accountId === undefined) {
    setEdits((existing) => ({ accountId: opening.accountId, ...existing }));
  }
  const form: LoanActionForm = { ...opening, ...edits };
  const view =
    status === 'ready' && current !== null
      ? loanActionView(
          form,
          {
            mode,
            loan: current.loan,
            started: current.started,
            remaining: current.remaining,
            accounts: accounts.data ?? [],
            categories: formCategories(offeredFrom, help, [form.interestCategoryId]),
            info,
            marks,
            settings,
            today,
            startDate: current.startDate,
          },
          words,
          touched,
        )
      : null;
  const left = current === null ? null : leftText(current.remaining, info, settings);

  const save = () => {
    if (!view?.canSave || view.amount === null || session.submitting.current) return;
    if (heldLoanActions.holdsAny(heldIds)) return;
    const { amount, interest } = view;
    const { date } = form;
    const interestWrite =
      interest === null
        ? {}
        : {
            interest: interest.interest ?? 0,
            interestCategoryId: interest.category?.value ?? null,
          };
    setSaveError(null);
    session.run(
      () =>
        heldLoanActions.hold(
          heldIds,
          write({ amount, date, today, accountId: view.accountId, ...interestWrite }),
        ),
      (result) => {
        if (result.kind === 'refused') {
          setSaveError(refusalText(words, result.reason, left));
          return;
        }
        onClose();
        guardSecondPress();
        announce(words.saved, loan.id, result.undo);
      },
      (error) => {
        // A change the Save Tracker kept is retried and reported by the save banner; the dialog
        // stays open and quiet, as the Goal dialogs do (toastIfNotKept). So does "Go back" on a
        // filed return.
        if (keep(error, onClose)) return;
        if (error instanceof UncheckedSaveError) {
          // It may be saved: the dialog closes, so that it cannot be pressed again unseen.
          onClose();
          guardSecondPress();
          toast.error(words.unchecked);
        } else if (!(error instanceof DeclinedWriteError)) setSaveError(words.failed);
      },
      { close: 'stay-open' },
    );
  };

  return {
    status,
    words,
    info,
    today,
    form,
    categories: offeredFrom,
    help,
    view,
    saving: session.controls.saving,
    held,
    // On its way for the first time is not "not saved" yet.
    kept: held && failedSinceIdle,
    unsavedCount,
    saveError,
    cancel: session.controls.cancel,
    discard: session.controls.discard,
    change: (patch) => {
      // A refusal or failed save speaks of what was sent; a change makes it stale.
      setSaveError(null);
      setEdits((existing) => ({ ...existing, ...patch }));
    },
    touch: () => {
      setTouched(true);
    },
    save,
  };
}

/**
 * The container of the Collect payment / Pay loan dialog (Record Payment). On an Installments Loan
 * it pays the soonest waiting Installment, even one paid early (paying January clears January);
 * the shortfall or surplus against it follows the plan rule. It waits for the list of Installments:
 * a payment saved before it would pay none, and the Installment could be collected again.
 */
export function useLoanPayment(loan: Loan, onClose: () => void): LoanActionData {
  const pay = usePayLoan(announceLatePayment);
  const rows = useLoanEditorRows(loan.id);
  const waiting = rows.data?.waiting ?? [];
  const paying = installmentPaid(waiting);
  const { today } = useOpenedOnToday();
  const helpRead = useCategoryHelp(today);
  return useLoanActionDialog(
    'pay',
    loan,
    onClose,
    (input) =>
      pay.mutateAsync({
        loanId: loan.id,
        seen: paymentSide(loan),
        ...input,
        paying,
      }),
    [rows],
    waiting.find((row) => row.id === paying)?.interest ?? null,
    helpRead,
  );
}
