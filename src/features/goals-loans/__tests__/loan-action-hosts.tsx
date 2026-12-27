import { useLoan } from '@/db/loans';
import type { LoanId } from '@/domain';
import { useState } from 'react';

import { ForgiveDialog } from '../components/ForgiveDialog';
import { RespreadButton } from '../components/RespreadButton';
import { useLoanForgive } from '../hooks/use-loan-forgive';
import { useLoanRespread } from '../hooks/use-loan-respread';

/** Says whether the Loan is settled once it has loaded, so a test can wait for it. */
export function Settled({ loanId }: { loanId: LoanId }) {
  const loan = useLoan(loanId);
  if (loan.data === undefined) return null;
  return <output>{loan.data?.settled === true ? 'Loan settled' : 'Loan open'}</output>;
}

function ForgiveInner({ loanId, onClose }: { loanId: LoanId; onClose: () => void }) {
  return <ForgiveDialog data={useLoanForgive(loanId, onClose)} />;
}

/** The Forgive dialog as a Loan page opens it, with the Loan's state beside it. */
export function ForgiveHost({ loanId }: { loanId: LoanId }) {
  const [open, setOpen] = useState(true);
  return (
    <>
      <Settled loanId={loanId} />
      {open && (
        <ForgiveInner
          loanId={loanId}
          onClose={() => {
            setOpen(false);
          }}
        />
      )}
    </>
  );
}

/** The Respread button as a Loan page shows it; `always` shows it even when not offered. */
export function RespreadHost({ loanId, always = false }: { loanId: LoanId; always?: boolean }) {
  const data = useLoanRespread(loanId);
  return (
    (always || data.offered) && <RespreadButton saving={data.saving} onRespread={data.respread} />
  );
}
