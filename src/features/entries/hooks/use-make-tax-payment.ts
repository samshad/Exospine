import {
  type MadeTaxPayment,
  type MakeTaxPaymentInput,
  type MakeTaxPaymentResult,
  type UndoTaxPaymentResult,
  useMakeTaxPaymentWrite,
  useReadTaxPaidAgain,
  useUndoMakeTaxPaymentWrite,
} from '@/db';

import { holdEntries } from '@/components/domain/held-entries';
import { holdPayment } from '@/components/domain/held-payments';

/**
 * "Make it a tax payment" (#706). The Entry and the filed period are held from the press until the
 * write settles: the stored expense names no filing yet, so the filing is held by its id.
 */
export function useMakeTaxPayment(
  onLate?: (result: MakeTaxPaymentResult | UndoTaxPaymentResult) => void,
) {
  const readPaid = useReadTaxPaidAgain();
  const make = useMakeTaxPaymentWrite(onLate);
  const undo = useUndoMakeTaxPaymentWrite(onLate);
  return {
    isPending: make.isPending || undo.isPending,
    make: (input: MakeTaxPaymentInput): Promise<MakeTaxPaymentResult> =>
      holdEntries([input.entry], holdPayment(input.filingId, make.mutateAsync(input), readPaid)),
    undo: (made: MadeTaxPayment): Promise<UndoTaxPaymentResult> =>
      holdEntries([made.before], holdPayment(made.filingId, undo.mutateAsync(made), readPaid)),
  };
}
