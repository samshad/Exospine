import type { Book } from '@/domain';
import type { ComponentProps } from 'react';

import { TaxPaymentDialog } from './components/TaxPaymentDialog';
import { type PaymentOpening, useTaxPaymentDialog } from './hooks/use-tax-payment-dialog';
import type { SettlementFiling } from './model/tax-payment';

export function TaxPaymentWindow({
  opening,
  of,
  books,
  waits,
  onClose,
  onCloseAutoFocus,
}: {
  opening: PaymentOpening;
  of: SettlementFiling;
  books: readonly Book[];
  /** A payment of this filing is not saved yet. */
  waits: boolean;
  onClose: () => void;
  onCloseAutoFocus: ComponentProps<typeof TaxPaymentDialog>['onCloseAutoFocus'];
}) {
  const data = useTaxPaymentDialog(opening, of, books, waits, onClose);
  return (
    <TaxPaymentDialog
      direction={opening.direction}
      filing={of.filing}
      data={data}
      onCloseAutoFocus={onCloseAutoFocus}
    />
  );
}
