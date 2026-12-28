import { TouchedAmountField } from '@/components/domain';

import type { LoanEditorData } from '../model/loan-editor';
import { PAY_EACH_LABEL } from '../model/loan-messages';

/** The optional amount an Account Loan's Installments are planned with. */
export function LoanPayEachField({ data }: { data: LoanEditorData }) {
  const { form, change, errors, currency } = data;
  if (currency === null) return null;
  return (
    <TouchedAmountField
      id="loan-pay-each"
      label={PAY_EACH_LABEL[form.direction]}
      value={form.payEachText}
      currency={currency}
      error={errors.payment}
      onChange={(payEachText) => {
        change({ payEachText });
      }}
      onTouch={data.leavePayEach}
    />
  );
}
