import { useEffect, useState } from 'react';

import { useCloseAccount } from '@/db';
import { type Account, EMPTY_CLOSE_PLAN, type Loan } from '@/domain';

import { LoanMoreDialog } from '../components/LoanMoreDialog';
import { LoanPaymentDialog } from '../components/LoanPaymentDialog';
import { useLoanMore } from '../hooks/use-loan-more';
import { useLoanPayment } from '../hooks/use-loan-payment';

function PayHost({ loan, close }: { loan: Loan; close: () => void }) {
  return <LoanPaymentDialog data={useLoanPayment(loan, close)} />;
}
function MoreHost({ loan, close }: { loan: Loan; close: () => void }) {
  return <LoanMoreDialog data={useLoanMore(loan, close)} />;
}

/** Hands the test the Accounts screen's close, to run while the dialog is open. */
export type Elsewhere = (close: (account: Account) => Promise<unknown>) => void;

function ElsewhereHost({ elsewhere }: { elsewhere: Elsewhere }) {
  const { mutateAsync } = useCloseAccount();
  useEffect(() => {
    elsewhere((account) =>
      mutateAsync({ account, primaryId: null, plan: EMPTY_CLOSE_PLAN, viewedBookId: null }),
    );
  }, [elsewhere, mutateAsync]);
  return null;
}

/** One dialog over a Loan; once it closes, a line says so and it can be opened again. */
export function LoanDialogHost({
  mode,
  loan,
  elsewhere,
}: {
  mode: 'pay' | 'more';
  loan: Loan;
  elsewhere: Elsewhere;
}) {
  const [open, setOpen] = useState(true);
  const close = () => {
    setOpen(false);
  };
  if (!open)
    return (
      <>
        <p>The dialog closed</p>
        <button
          type="button"
          onClick={() => {
            setOpen(true);
          }}
        >
          Open again
        </button>
      </>
    );
  return (
    <>
      <ElsewhereHost elsewhere={elsewhere} />
      {mode === 'pay' ? (
        <PayHost loan={loan} close={close} />
      ) : (
        <MoreHost loan={loan} close={close} />
      )}
    </>
  );
}
