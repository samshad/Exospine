import type { LoanId } from '@/domain';
import type { ReactNode } from 'react';

import { EDIT_TEXT } from '../model/loan-text';
import { LoanEditLink } from './LoanEditLink';

/**
 * The Loan page's header buttons: `lead` (an archived Loan's "Restore"), Edit (story 80), then the
 * other actions through `more`. The group wraps and stacks at narrow widths.
 */
export function LoanHeaderActions({
  loanId,
  lead,
  more,
}: {
  loanId: LoanId;
  lead?: ReactNode;
  more?: ReactNode;
}) {
  return (
    <>
      {lead}
      <LoanEditLink loanId={loanId} text={EDIT_TEXT} />
      {more}
    </>
  );
}
