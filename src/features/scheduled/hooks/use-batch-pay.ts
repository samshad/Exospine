import {
  announceHeldBack,
  announceLateUndo,
  announceUncheckedPayment,
  type HeldBack,
} from '@/components/domain/announce-loan-payment';
import {
  heldInstallments,
  holdEntries,
  holdLoanUndo,
  holdsEntries,
  holdUndone,
  runHolds,
} from '@/components/domain/held-entries';
import { newEntryId, useResolve, useUndoResolution } from '@/db';
import { useUndoLoanAction } from '@/db/loans';
import {
  BATCH_UNCHECKED_TEXT,
  type BookScope,
  type CivilDate,
  type Entry,
  installmentsDueFiled,
  type LoanUndo,
  parseLoanId,
  payFailedText,
  planBatchPay,
  RESOLUTION_FIELDS,
  type ResolutionBlockContext,
  type ScheduleKind,
  SCHEDULE_KINDS,
  undoStaysText,
  utcMillis,
} from '@/domain';
import { LOAN_UNCHECKED_TEXT } from '@/domain/loans/loan-pay-text';
import { deviceNow } from '@/shared/lib/device-clock';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { useRef, useState } from 'react';
import { toast } from 'sonner';

import { paidBatchText, undidText } from '../model/batch-texts';
import { undoBatch } from './undo-batch';

/** What the page shows: the Book scope and the last Due date it lists; later Installment passes read the same. */
export interface BatchView {
  readonly scope: BookScope;
  readonly dueBy: CivilDate;
}

/** The batch action `run`; `pending` is true while its write runs, so a view can disable the button. */
export interface BatchPay {
  readonly run: () => void;
  readonly pending: boolean;
}

/**
 * "Pay all due" and "Pay Subscriptions": every waiting row of `kinds` due today or earlier is paid
 * today in one write; Installments pay through the loan rule, loan by loan, after it. Rows a closed Account or an archived record blocks, and rows settled
 * meanwhile, are counted as not paid (ADR 0019). One Undo takes the whole batch back, saying
 * what it could not undo. A held row, and every Installment of a Loan with a held write, stays
 * waiting and counts as not paid. A second tap while the write runs does nothing, so the same rows are never
 * planned twice. A run that changed nothing says so; one that wrote some of it
 * and then stopped says how, and offers Undo for what it wrote.
 */
export function useBatchPay(
  waiting: readonly Entry[],
  lookups: ResolutionBlockContext,
  today: CivilDate,
  view: BatchView,
  kinds: readonly ScheduleKind[] = SCHEDULE_KINDS,
): BatchPay {
  const resolve = useResolve();
  const undo = useUndoResolution();
  const undoLoan = useUndoLoanAction(announceLateUndo);
  // A ref, not state: a second tap in the same instant sees it before React re-renders.
  const running = useRef(false);
  const [pending, setPending] = useState(false);
  const finish = () => {
    running.current = false;
    setPending(false);
  };
  const payAll = () => {
    if (running.current) return;
    const eligible = (kind: ScheduleKind | null) => kind !== null && kinds.includes(kind);
    const allDue = installmentsDueFiled(waiting, {
      ...lookups,
      today,
      originalDay: false,
      eligible,
    });
    const skip = heldInstallments(waiting);
    // Every Installment the run will try, for what a failure says.
    const due = allDue.filter((row) => !skip.has(row.id));
    const planned = planBatchPay(waiting, {
      ...lookups,
      fallbackId: newEntryId,
      now: utcMillis(deviceNow()),
      today,
      kinds,
      skip,
    });
    const { loans } = planned;
    // An editor's write of a held row stands, so the row counts as not paid.
    const plans = planned.plans.filter((plan) => !holdsEntries(plan.before));
    const held = planned.plans.length - plans.length + allDue.length - due.length;
    const blocked = planned.blocked + held;
    if (plans.length === 0 && loans.length === 0) {
      toast(paidBatchText(0, blocked));
      return;
    }
    running.current = true;
    setPending(true);
    const count = plans.length + due.length;
    const direction = (plans[0]?.rows[0] ?? due[0])?.direction ?? 'outflow';
    // Each reason is said once a run, also when a kept save finds the Installment paid later.
    const heldBack = new Set<HeldBack>();
    const onHeldBack = (refused: HeldBack) => {
      if (!heldBack.has(refused)) announceHeldBack(refused);
      heldBack.add(refused);
    };
    // Installments pay loan by loan after the plans, each its own write (owner decision 3).
    const installments =
      loans.length === 0
        ? {}
        : {
            loans: {
              steps: loans,
              skip,
              held: { ...runHolds, waiting },
              today,
              scope: view.scope,
              dueBy: view.dueBy,
              originalDay: false,
              eligible,
              onHeldBack,
            },
          };
    const failed = (error: unknown) => {
      finish();
      toastIfNotKept(error, payFailedText(count, direction));
    };
    const paying = resolve.mutateAsync({ plans, fields: RESOLUTION_FIELDS, ...installments });
    // The bills wait from the press: an editor would else write over the payment (#700).
    const bills = plans.flatMap((plan) => plan.before);
    holdEntries(bills, paying).then((result) => {
      finish();
      const loanUndos = result.loanUndos ?? [];
      const billsUnchecked = result.unchecked === true;
      const loanUnchecked = result.loanUnchecked === true;
      const billUndos = billsUnchecked ? [] : result.undo;
      const paid = billUndos.length + loanUndos.length;
      // A run that stopped at a payment it could not check never tried the rest: only what was
      // checked is counted.
      const notPaid =
        loanUnchecked || billsUnchecked
          ? 0
          : blocked + result.settled.length + (result.heldBack ?? 0) + (result.loanRefused ?? 0);
      const text = paidBatchText(paid, notPaid, result.loanStopped);
      if (paid === 0) {
        if (loanUnchecked) announceUncheckedPayment();
        if (billsUnchecked) toast.error(BATCH_UNCHECKED_TEXT);
        if (!loanUnchecked && !billsUnchecked && (heldBack.size === 0 || notPaid > 0)) toast(text);
        return;
      }
      showUndoToast(text, {
        undo: async () => {
          const held = <T>(one: LoanUndo, write: Promise<T>): Promise<T> => {
            // A run only pays Installments, so the first row as it was names the Loan.
            const loan = parseLoanId(one.before[0]?.loanId ?? '');
            return loan.ok ? holdLoanUndo(loan.value, one, write) : write;
          };
          const run = undoBatch({
            loanUndos,
            // Its own hold lasts as long as a write the Save Tracker kept, past the run.
            undoLoan: (one) => held(one, undoLoan.mutateAsync(one)),
            undos: billUndos,
            undoRows: (undos) => holdUndone(undos, undo.mutateAsync(undos)),
          });
          // Every Loan and bill waits from the press, not only the one whose Undo is being written.
          for (const one of loanUndos) void held(one, run);
          void holdUndone(billUndos, run);
          const done = await run;
          const { undone, refused, kept, failed: stay } = done;
          const unsure = done.loanUnchecked || done.billsUnchecked;
          // One that could not be checked may be undone, so then it is not said that nothing was.
          if (stay > 0 && undone + kept === 0 && !unsure) toast.error(undoStaysText('pay'));
          else if (undone + kept + stay + refused.length > 0)
            toast(undidText(undone, refused, done));
          // Last, so that it lies in front of the other toast.
          if (done.loanUnchecked) toast.error(LOAN_UNCHECKED_TEXT);
          if (done.billsUnchecked) toast.error(BATCH_UNCHECKED_TEXT);
        },
        failedMessage: undoStaysText('pay'),
      });
      // Last, so that it lies in front of the other toast.
      if (loanUnchecked) announceUncheckedPayment();
      if (billsUnchecked) toast.error(BATCH_UNCHECKED_TEXT);
    }, failed);
  };
  return { run: payAll, pending };
}
