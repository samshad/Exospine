import {
  announceLateUndo,
  announceLoanPayment,
  announcePaymentError,
  type PaymentOutcome,
} from '@/components/domain/announce-loan-payment';
import { holdEntries, holdLoanUndo } from '@/components/domain/held-entries';
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { useFormatting, useOpenedOnToday } from '@/components/domain';
import { KeptPaymentError, useLoan, usePayLoanUntilChecked, useUndoLoanAction } from '@/db/loans';
import {
  editorPaidOn,
  type CivilDate,
  type Entry,
  isInstallment,
  loanStepOf,
  parseLoanId,
  payFailedText,
} from '@/domain';
import {
  leftText,
  PAYMENT_RECORDED_TEXT,
  PAYMENT_UNCHECKED_TEXT,
} from '@/domain/loans/loan-pay-text';
import { UncheckedSaveError } from '@/shared/lib/retrying-save';
import { toast } from 'sonner';

import type { FormErrors } from '../model/entry-form';
import type { SavingSession } from './use-saving-session';

/** Mark paid on a waiting Installment: the loan payment, its Undo and what is left on the Loan. */
export interface LoanResolve {
  readonly pay: ReturnType<typeof usePayLoanUntilChecked>;
  readonly undo: ReturnType<typeof useUndoLoanAction>;
  /** What the Loan has left, formatted for "Only $X left"; null when unknown. */
  readonly left: string | null;
  /** The device's today: a payment may not be dated after it. */
  readonly today: CivilDate;
}

/** The loan payment of the open editor's row; `left` is read only for a waiting Installment. */
export function useLoanResolve(row: Entry | null): LoanResolve {
  const pay = usePayLoanUntilChecked();
  const undo = useUndoLoanAction(announceLateUndo);
  const { findCurrency, settings } = useFormatting();
  const { today } = useOpenedOnToday();
  const parsed =
    row !== null && isInstallment(row) && row.loanId !== null ? parseLoanId(row.loanId) : null;
  const loan = useLoan(parsed?.ok ? parsed.value : null).data ?? null;
  const left =
    loan === null ? null : leftText(loan.remaining, findCurrency(loan.loan.currency), settings);
  return { pay, undo, left, today };
}

/** A refused payment: the editor stays open with its edits and the refusal has been said. */
class PaymentRefused extends Error {}

/**
 * True when a payment that was not written leaves nothing to press again: its Installment was paid
 * meanwhile, or may be gone, and the person looks at the payments first.
 */
function endsPaying(error: unknown): boolean {
  const end = error instanceof KeptPaymentError ? error.end() : null;
  return end?.kind === 'done' || end?.reason === 'not-recorded';
}

/**
 * Mark paid on an Installment pays it through the loan rule with the editor's paid date, amount
 * and Account (stories 22, 113; rule 15), and shows the loan Undo. The editor waits for a payment
 * that is kept. Returns false for any other row.
 */
export function payInstallmentFromEditor(
  deps: {
    readonly session: SavingSession;
    readonly loan: LoanResolve;
    readonly flow: { readonly setErrors: (errors: FormErrors) => void };
    readonly openedOn: CivilDate;
  },
  stored: Entry,
  edited: Entry,
): boolean {
  if (!isInstallment(stored)) return false;
  const step = loanStepOf(stored, editorPaidOn(edited.occurredOn, deps.openedOn), edited.amount);
  if (step === null) return true;
  const { loan, session } = deps;
  const failedText = payFailedText(1, stored.direction);
  const announce = (outcome: PaymentOutcome) => {
    announceLoanPayment(outcome, loan.left, (undo) =>
      holdLoanUndo(step.loanId, undo, loan.undo.mutateAsync(undo)),
    );
  };
  session.run(
    async () => {
      const paid = loan.pay.mutateAsync({
        loanId: step.loanId,
        seen: step.seen,
        amount: step.amount,
        interest: step.interest,
        date: step.paidOn,
        today: loan.today,
        accountId: edited.accountId,
        paying: step.rowId,
        exact: true,
      });
      // Held from the press: Record payment of this Loan and another editor of this row wait for it.
      const result = await holdEntries([stored], heldLoanActions.hold([`pay:${step.loanId}`], paid))
        // Caught on the write alone: an error after it must not say that nothing was changed.
        .catch((error: unknown) => {
          announcePaymentError(error, failedText);
          // It may be saved: the editor closes, so that it cannot be pressed again unseen.
          if (error instanceof UncheckedSaveError) return null;
          throw error;
        });
      // A refusal is said here and keeps the editor open. Not `not-recorded`: the person looks at the
      // payments first, and the Installment may be gone, so the editor closes and says it then.
      if (result?.kind === 'refused' && result.reason !== 'not-recorded') {
        announce(result);
        throw new PaymentRefused();
      }
      return result;
    },
    (result) => {
      if (result !== null) announce(result);
    },
    (error) => {
      session.wait(error, {
        close: true,
        uncheckedText: PAYMENT_UNCHECKED_TEXT,
        // A kept payment gives back no Undo.
        landed: () => toast(PAYMENT_RECORDED_TEXT),
        refused: (reason, close) => {
          // Null: the lasting message says why.
          if (reason === null) deps.flow.setErrors({ general: failedText });
          // A toast, as at the press: with its row gone, the form is not on the screen once it is on.
          else toast.error(reason);
          if (endsPaying(error)) close();
        },
      });
    },
  );
  return true;
}
