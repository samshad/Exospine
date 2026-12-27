import { MoneyAmount } from '@/components/domain';
import { Button } from '@/components/ui/button';
import type { CurrencyCode, TotalAmount } from '@/domain';
import type { ReactNode } from 'react';

import { ADD_PAYMENT_TEXT, RAN_OUT_TEXT } from '../model/loan-text';

/**
 * "<amount> left, nothing scheduled" (story 79) with "Add payment", which opens the pay dialog.
 * `actions` is the slot for the other buttons; the row wraps and the buttons stack full width
 * below 360 px.
 */
export function LoanBanner({
  left,
  currency,
  onAddPayment,
  actions,
}: {
  left: TotalAmount;
  currency: CurrencyCode;
  onAddPayment: () => void;
  actions?: ReactNode;
}) {
  return (
    <div
      role="status"
      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 rounded-lg border p-3"
    >
      <p className="min-w-0 break-words">
        <MoneyAmount value={left} currency={currency} />
        {RAN_OUT_TEXT}
      </p>
      <div className="flex flex-wrap gap-2 max-[359px]:w-full max-[359px]:flex-col">
        <Button type="button" onClick={onAddPayment}>
          {ADD_PAYMENT_TEXT}
        </Button>
        {actions}
      </div>
    </div>
  );
}
