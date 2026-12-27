import { Button } from '@/components/ui/button';
import type { LoanId } from '@/domain';
import { modalState } from '@/shared/lib/modal-route';
import { Link, useLocation } from 'react-router';

import { loanEditPath } from '../model/loan-text';

/** Opens the Loan's editor over the page it stands on. */
export function LoanEditLink({
  loanId,
  text,
  className,
}: {
  loanId: LoanId;
  text: string;
  className?: string;
}) {
  const location = useLocation();
  return (
    <Button asChild variant="outline" className={className}>
      <Link to={loanEditPath(loanId)} state={modalState(location)}>
        {text}
      </Link>
    </Button>
  );
}
