import { announceResolution, UnsavedLine, useFormatting } from '@/components/domain';
import {
  announceLatePayment,
  announceLateUndo,
  announceLoanPayment,
  announcePaymentError,
} from '@/components/domain/announce-loan-payment';
import { holdLoanUndo, holdsEntries } from '@/components/domain/held-entries';
import { heldLoanActions } from '@/components/domain/held-loan-actions';
import { newEntryId, useResolve, useSaveState, useUndoResolution } from '@/db';
import { useLoans, usePayLoan, useUndoLoanAction } from '@/db/loans';
import {
  ALL_BOOKS_SCOPE,
  type CivilDate,
  isInstallment,
  loanStepOf,
  payFailedText,
  planResolution,
  refusedText,
  RESOLUTION_FIELDS,
  SKIP_FAILED_TEXT,
  type ResolveAction,
  resolutionBlock,
  resolutionOutcome,
  utcMillis,
} from '@/domain';
import { leftText } from '@/domain/loans/loan-pay-text';
import { deviceNow } from '@/shared/lib/device-clock';
import { newId } from '@/shared/lib/new-id';
import { RefusedSaveError } from '@/shared/lib/refused-save';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { createElement, useRef } from 'react';
import { toast } from 'sonner';

import type { ScheduledLookups, WaitingItem } from '../model/scheduled-page';

/**
 * Pay now / Receive or Skip on one row, dated today. A loan row pays through the loan rule and
 * shows the loan Undo. A blocked row says why and writes nothing
 * (story 74); a row settled meanwhile says so (story 75); a done one offers Undo. A payment that
 * changed nothing says so; a failed Skip stays quiet. A row does nothing more while its write or
 * its filed-return question is open, or while an editor's write of it is held; a kept one says so.
 */
export function useRowResolution(
  lookups: ScheduledLookups,
  today: CivilDate,
): (item: WaitingItem, action: ResolveAction) => void {
  const resolve = useResolve();
  const undo = useUndoResolution();
  const payLoan = usePayLoan(announceLatePayment);
  const undoLoan = useUndoLoanAction(announceLateUndo);
  const { findCurrency, settings } = useFormatting();
  const loans = useLoans(ALL_BOOKS_SCOPE);
  const { failedSinceIdle, unsavedCount } = useSaveState();
  // One loan payment at a time: a second tap reads after the first wrote, so its exact guard sees
  // the Installment paid and writes nothing (no double payment).
  const loanTurn = useRef<Promise<unknown>>(Promise.resolve());
  const open = useRef(new Set<string>());
  return (item, action) => {
    const [first] = item.halves;
    if (first === undefined) return;
    const block = resolutionBlock(item.halves, lookups);
    // A Closed Account's row shows no actions, so only the other reasons have a text.
    if (block === 'account-closed') return;
    if (block !== null) {
      toast(refusedText(action, block));
      return;
    }
    if (open.current.has(first.id)) return;
    if (holdsEntries(item.halves)) {
      // Kept, not on its way for the first time: say why. One message, however often pressed.
      if (failedSinceIdle) {
        toast(createElement(UnsavedLine, { count: unsavedCount }), { id: 'held-row' });
      }
      return;
    }
    const release = () => open.current.delete(first.id);
    const failed = (error: unknown) => {
      release();
      if (action === 'pay') announcePaymentError(error, payFailedText(1, first.direction));
      // A Skip that failed in storage stays quiet; a refused one is never tried again.
      else if (error instanceof RefusedSaveError) toastIfNotKept(error, SKIP_FAILED_TEXT);
    };
    if (isInstallment(first)) {
      // An Installment pays through the loan rule, once, and is never skipped (owner decision 4).
      const step = action === 'pay' ? loanStepOf(first, today, null) : null;
      if (step === null) return;
      open.current.add(first.id);
      const { rowId: paying, paidOn: date, loanId, amount, interest, accountId, seen } = step;
      // Held from the press: Record payment of this Loan waits for it.
      const paid = heldLoanActions.hold(
        [`pay:${loanId}`],
        loanTurn.current.then(() =>
          payLoan.mutateAsync({
            loanId,
            seen,
            amount,
            interest,
            accountId,
            date,
            today,
            paying,
            exact: true,
          }),
        ),
      );
      loanTurn.current = paid.catch(() => undefined);
      paid.then((result) => {
        release();
        // What the Loan has left, as the editor path says it ("Only $X left").
        const loan = loans.data?.find((one) => one.loan.id === loanId);
        const left =
          loan === undefined
            ? null
            : leftText(loan.remaining, findCurrency(loan.loan.currency), settings);
        announceLoanPayment(result, left, (one) =>
          holdLoanUndo(loanId, one, undoLoan.mutateAsync(one)),
        );
      }, failed);
      return;
    }
    const plan = planResolution(item.halves, {
      action,
      paidOn: today,
      amount: null,
      fromNowOn: false,
      nextIds: item.halves.map(() => newEntryId()),
      nextGroup: first.transferGroup === null ? null : newId(),
      now: utcMillis(deviceNow()),
    });
    open.current.add(first.id);
    resolve.mutateAsync({ plans: [plan], fields: RESOLUTION_FIELDS }).then((result) => {
      release();
      announceResolution(resolutionOutcome(action, first.direction, result), (written) =>
        undo.mutateAsync([written]),
      );
    }, failed);
  };
}
