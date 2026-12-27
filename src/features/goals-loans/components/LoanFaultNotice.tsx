import type { LoanId } from '@/domain';
import { useId } from 'react';

import type { LoanFaultNoticeText } from '../model/loan-fault-text';
import { EDIT_LOAN_TEXT } from '../model/loan-text';
import { LoanEditLink } from './LoanEditLink';
import { LoanRepairChoice, type LoanRepairData } from './LoanRepairChoice';

/** What is stored wrong on this Loan and how to mend it; its first line names it. */
export function LoanFaultNotice({
  loanId,
  notice,
  repair,
}: {
  loanId: LoanId;
  notice: LoanFaultNoticeText;
  /** The ways out that a press can write; they take the place of the steps. */
  repair: LoanRepairData | null;
}) {
  const wrongId = useId();
  const [wrong, ...steps] = notice.lines;
  return (
    <div
      role="status"
      aria-labelledby={wrongId}
      className="flex flex-col items-start gap-2 rounded-lg border p-3"
    >
      <p id={wrongId} className="max-w-full font-medium break-words">
        {wrong}
      </p>
      {repair !== null && <LoanRepairChoice loanId={loanId} repair={repair} />}
      {repair === null &&
        steps.map((step) => (
          <p key={step} className="max-w-full break-words">
            {step}
          </p>
        ))}
      {repair === null && notice.edit && (
        <LoanEditLink loanId={loanId} text={EDIT_LOAN_TEXT} className="max-[359px]:w-full" />
      )}
    </div>
  );
}
