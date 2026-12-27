import { useDeviceToday } from '@/components/domain';
import { useArchiveLoan, useLoan, useLoanEditorRows, useRestoreLoan } from '@/db/loans';
import {
  type CivilDate,
  type Loan,
  loanActionsOffered,
  planArchive,
  planRestore,
  restoreAsksForPlan,
} from '@/domain';
import type { EditorSession } from '@/shared/hooks/use-editor-session';
import { archiveFailedText, unarchiveFailedText } from '@/shared/lib/manage-row-texts';
import { guardSecondPress } from '@/shared/lib/second-press';
import { useState } from 'react';

import { archiveWarning, type LoanArchiveData, restoreBody } from '../model/loan-archive-form';
import { archivedText, unarchivedText } from '../model/goal-messages';
import { FIRST_DUE_BEFORE_START_TEXT } from '../model/loan-messages';
import { runLoanSwitch, sayLateLoanSwitch } from './say-loan-switch';
import { useLoanDoubled } from './use-loan-doubled';

/** How a screen runs a write: an editor's session, or the row runner of the Loan page. */
export interface LoanRunner {
  readonly run: EditorSession['run'];
  readonly busy: boolean;
}

type Open = 'archive' | 'restore' | null;

/**
 * Container for archiving and restoring one Loan (stories 91, 92). Archive asks first and has no
 * Undo (plan §10 item 12), so its toast is plain. A Loan that remembers a plan (a count above 0) asks "Turn the plan
 * back on?"; one with none (Flexible, or archived with 0 waiting) has nothing to turn back on and restores at once.
 */
export function useLoanArchive({ run, busy }: LoanRunner, loan: Loan | null): LoanArchiveData {
  const name = loan?.name ?? '';
  const archive = useArchiveLoan(sayLateLoanSwitch(name, archiveFailedText(name)));
  const restore = useRestoreLoan(sayLateLoanSwitch(name, unarchiveFailedText(name)));
  // Only Archive needs the waiting Installments: an archived Loan (Manage's archived rows) reads nothing.
  const liveId = loan === null || loan.isArchived ? null : loan.id;
  const rows = useLoanEditorRows(liveId);
  const doubled = useLoanDoubled(liveId);
  // Archive asks nothing about what is left, so `settled` is not looked up here.
  const offered =
    loan !== null && (loan.isArchived || loanActionsOffered(loan, false, doubled).archive);
  const today = useDeviceToday();
  const [open, setOpen] = useState<Open>(null);
  const [picked, setPicked] = useState<CivilDate | null>(null);
  const close = () => {
    setOpen(null);
    setPicked(null);
  };

  // The Start date and the payments made, read only while the Restore dialog is open. Until they
  // are there nothing is said: the write checks the same rule on its own read.
  const stored = useLoan(open === 'restore' ? (loan?.id ?? null) : null).data;
  const firstOn = picked ?? today;
  const planRefused =
    loan !== null && stored
      ? planRestore(loan, {
          remaining: stored.remaining,
          paymentsMade: stored.paymentsMade,
          startOn: stored.startDate,
          firstOn,
          withPlan: true,
        })
      : null;

  const waiting = rows.data?.waiting ?? [];
  const planned = loan === null ? null : planArchive(loan, waiting);
  // Archive waits for the waiting-Installments read, so the dialog never shows a wrong count.
  const holdArchive = loan?.isArchived !== true && !rows.isSuccess;
  const count = planned?.ok === true ? planned.value.archivedInstallmentCount : null;

  const confirmArchive = () => {
    if (loan === null) return;
    close();
    guardSecondPress();
    // No Undo: the toast is plain, as an Unarchive's.
    runLoanSwitch(run, name, {
      write: () => archive.mutateAsync(loan.id),
      doneText: archivedText(name),
      failedText: archiveFailedText(name),
    });
  };
  const confirmRestore = (withPlan: boolean) => {
    if (loan === null) return;
    close();
    // A Loan with no plan to turn back on restores with no dialog.
    if (open !== null) guardSecondPress();
    runLoanSwitch(run, name, {
      write: () => restore.mutateAsync({ loanId: loan.id, firstOn, withPlan }),
      doneText: unarchivedText(name),
      failedText: unarchiveFailedText(name),
    });
  };

  return {
    archived: loan?.isArchived === true,
    offered,
    busy: busy || holdArchive,
    toggle: () => {
      if (loan === null || !offered || busy || holdArchive) return;
      if (!loan.isArchived) setOpen('archive');
      else if (!restoreAsksForPlan(loan)) confirmRestore(false);
      else setOpen('restore');
    },
    archive: {
      open: open === 'archive' && offered,
      name,
      message: archiveWarning(count ?? 0),
      busy,
      onConfirm: confirmArchive,
      onClose: close,
    },
    restore: {
      open: open === 'restore' && loan !== null,
      name,
      message: restoreBody(loan?.archivedInstallmentCount ?? 0),
      busy,
      today,
      firstOn,
      firstOnError:
        planRefused?.ok === false && planRefused.error === 'first-due-before-start'
          ? FIRST_DUE_BEFORE_START_TEXT
          : null,
      onFirstOn: setPicked,
      onWithPlan: () => {
        confirmRestore(true);
      },
      onWithoutPlan: () => {
        confirmRestore(false);
      },
      onClose: close,
    },
  };
}
