import { type Loan, type LoanId, loanActionsOffered } from '@/domain';
import { LOAN_LOAD_FAILED_TEXT } from '@/domain/loans/loan-pay-text';
import { LOAN_TEXT } from '@/shared/lib/common-texts';
import { lazyNamed } from '@/shared/lib/lazy-page';
import { Suspense, useState } from 'react';

import { ItemRoute } from './components/ItemRoute';
import { LoanDetailView } from './components/LoanDetailView';
import { useLoanForgive } from './hooks/use-loan-forgive';
import { useLoanMore } from './hooks/use-loan-more';
import { useLoanPayment } from './hooks/use-loan-payment';
import { useLoanRespread } from './hooks/use-loan-respread';
import { type LoanItem, useLoanLookup, useLoanPage } from './hooks/use-loan-page';
import { LOAN_GONE_TEXT } from './model/loan-text';

/** Each loads the first time its dialog opens, so the Loan page itself stays small. */
const LoanPaymentDialog = lazyNamed(
  () => import('./components/LoanPaymentDialog'),
  'LoanPaymentDialog',
);
const LoanMoreDialog = lazyNamed(() => import('./components/LoanMoreDialog'), 'LoanMoreDialog');
const ForgiveDialog = lazyNamed(() => import('./components/ForgiveDialog'), 'ForgiveDialog');

/** Read what a dialog needs only while it is open. */
function PayDialog({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  return <LoanPaymentDialog data={useLoanPayment(loan, onClose)} />;
}

function MoreDialog({ loan, onClose }: { loan: Loan; onClose: () => void }) {
  return <LoanMoreDialog data={useLoanMore(loan, onClose)} />;
}

function ForgiveHost({ loanId, onClose }: { loanId: LoanId; onClose: () => void }) {
  const data = useLoanForgive(loanId, onClose);
  return <ForgiveDialog data={data} />;
}

function LoanDetailLoaded({ item }: { item: LoanItem }) {
  const page = useLoanPage(item);
  const [dialog, setDialog] = useState<'pay' | 'more' | 'forgive' | null>(null);
  const respread = useLoanRespread(item.loan.id);
  const offered = loanActionsOffered(item.loan, item.settled);
  const close = () => {
    setDialog(null);
  };
  return (
    <>
      <LoanDetailView
        loan={item.loan}
        data={{
          ...page,
          canPay: offered.pay,
          canMore: offered.more,
          onPay: () => {
            setDialog('pay');
          },
          onMore: () => {
            setDialog('more');
          },
          canForgive: offered.forgive,
          onForgive: () => {
            setDialog('forgive');
          },
          respread: {
            offered: respread.offered,
            saving: respread.saving,
            onRespread: respread.respread,
          },
          list: {
            rows: page.rows,
            count: page.count,
            loading: page.listLoading,
            books: page.books,
            hasMore: page.hasMore,
            onMore: page.onMore,
          },
        }}
      />
      {dialog !== null && (
        <Suspense fallback={null}>
          {dialog === 'pay' && <PayDialog loan={item.loan} onClose={close} />}
          {dialog === 'more' && <MoreDialog loan={item.loan} onClose={close} />}
          {dialog === 'forgive' && <ForgiveHost loanId={item.loan.id} onClose={close} />}
        </Suspense>
      )}
    </>
  );
}

/** `/plan/loans/:loanId`. Behind a dialog the address prop stands in for the dialog's own. */
export function LoanDetailPage({ loanId }: { loanId?: string }) {
  return (
    <ItemRoute
      id={loanId}
      param="loanId"
      useLookup={useLoanLookup}
      loadingText={LOAN_TEXT}
      failedText={LOAN_LOAD_FAILED_TEXT}
      goneText={LOAN_GONE_TEXT}
    >
      {(item) => <LoanDetailLoaded key={item.loan.id} item={item} />}
    </ItemRoute>
  );
}
