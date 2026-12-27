import type { LoanActionData } from '../model/loan-payment-form';
import { LoanActionDialog } from './LoanPaymentDialog';

/** Lend more (Lent) or Borrow more (Borrowed) over a Flexible Loan's page. */
export function LoanMoreDialog({ data }: { data: LoanActionData }) {
  return <LoanActionDialog data={data} />;
}
