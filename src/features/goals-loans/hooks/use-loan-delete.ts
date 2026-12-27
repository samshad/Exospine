import { deleteTexts, runDelete } from '@/components/domain';
import { type DeleteLoanResult, useDeleteLoan, useUndoDeleteLoan } from '@/db/loans';
import { cantDeleteTitle, type Loan } from '@/domain';
import { archiveInsteadDialog } from '@/shared/lib/archive-instead';
import { guardSecondPress } from '@/shared/lib/second-press';
import { type RefObject, useState } from 'react';
import { useNavigate } from 'react-router';

import { deletedText, deleteFailedText } from '../model/goal-messages';
import type { LoanArchiveData } from '../model/loan-archive-form';
import { type LoanDeleteData, loanCantDeleteMessage } from '../model/loan-delete-text';
import { LOANS_PATH } from '../model/loan-text';
import type { LoanRunner } from './use-loan-archive';

const texts = deleteTexts('loan');

type Usage = Extract<DeleteLoanResult, { kind: 'refused' }>['usage'];

/** How a done delete leaves a screen that has nothing left to show (see {@link useLoanDelete}). */
export interface LoanLeave {
  readonly saved?: RefObject<boolean>;
}

/**
 * Delete of a Loan (story 93, 94): at once, no confirm, with an Undo toast. A Loan with a payment
 * or other row, or one a Recently Deleted item names, opens the "Can't delete" dialog instead.
 * With `leave` (the Loan's own page and editor, which have nothing left to show) a done delete goes
 * to the Loans list, where the Undo toast stays. The editor passes its `saved` flag: it does not go
 * Back (that pop lands late in a browser and beats the push), so the delete leaves by replacing the
 * editor's entry, and the flag lets an edited form leave without the discard dialog.
 */
export function useLoanDelete(
  { run }: LoanRunner,
  loan: Loan | null,
  archive: Pick<LoanArchiveData, 'offered' | 'toggle'>,
  leave?: LoanLeave,
): LoanDeleteData {
  const navigate = useNavigate();
  const remove = useDeleteLoan();
  const undo = useUndoDeleteLoan();
  const [refused, setRefused] = useState<Usage | null>(null);
  const close = () => {
    setRefused(null);
  };
  return {
    run: () => {
      if (loan === null) return;
      const runHere: LoanRunner['run'] =
        leave === undefined
          ? run
          : (write, done, failed, options) => {
              run(
                write,
                (result) => {
                  done(result);
                  if (leave.saved !== undefined) leave.saved.current = true;
                  void navigate(
                    LOANS_PATH,
                    leave.saved === undefined ? undefined : { replace: true },
                  );
                  if (leave.saved !== undefined) guardSecondPress();
                },
                failed,
                leave.saved === undefined ? options : { ...options, close: 'stay-open' },
              );
            };
      runDelete(runHere, {
        write: () => remove.mutateAsync({ loanId: loan.id }),
        onRefused: ({ usage }) => {
          setRefused(usage);
        },
        undo: ({ itemId }) => undo.mutateAsync({ itemId }),
        doneText: () => deletedText(loan.name),
        failedText: deleteFailedText(loan.name),
        undoFailedText: texts.undoFailed,
      });
    },
    cantDelete: archiveInsteadDialog(
      refused === null || loan === null
        ? null
        : {
            title: cantDeleteTitle(loan.name),
            message: loanCantDeleteMessage(refused),
            canArchiveInstead: !loan.isArchived && archive.offered,
          },
      close,
      archive.toggle,
    ),
  };
}
