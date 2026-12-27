import { heldPayments } from '@/components/domain/held-payments';
import { useTaxPaid } from '@/db/tax';
import { type FilingSlot, parseEntryId, type TaxFiling, paidLines } from '@/domain';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import { useReturnFocus } from '@/shared/hooks/use-return-focus';
import { newId } from '@/shared/lib/new-id';
import { useState } from 'react';

import type { PaymentActions } from '../components/FilingPayments';
import type { FiledMoney } from '../model/filed-lines';
import { filingSectionOf, todayFigures } from '../model/filing-section';
import { recordable, type SettlementFiling } from '../model/tax-payment';
import type { PaymentOpening } from './use-tax-payment-dialog';

/** What each filed period shows of its payments, and the one window that records another. */
export function useFilingPayments(slot: FilingSlot, money: FiledMoney) {
  const paid = useTaxPaid();
  const opener = useReturnFocus();
  const [opening, setOpening] = useState<PaymentOpening | null>(null);
  // Read here, beside `paid`, so that the window gets both in one render.
  const waits = useHoldsAny(heldPayments, opening === null ? [] : [opening.filingId]);

  const settlementOf = (filing: TaxFiling): SettlementFiling => {
    // Today's figures are those of the page, so only the page's own filing can take them.
    const isOwn = filingSectionOf(slot)?.own?.id === filing.id;
    return {
      filing,
      figures: filing.filedFigures ?? (isOwn ? todayFigures(slot) : null),
      paid: paid.data?.get(filing.id) ?? [],
    };
  };

  const payments: PaymentActions = {
    of: (filing) => {
      if (paid.data === undefined) return { lines: [], record: [] };
      const of = settlementOf(filing);
      return { lines: paidLines(of, money), record: recordable(of) };
    },
    onRecord: (filing, direction) => {
      const id = parseEntryId(newId());
      if (!id.ok) return;
      opener.remember();
      setOpening({ id: id.value, filingId: filing.id, direction });
    },
  };

  const filing = slot.filings.find((one) => one.id === opening?.filingId);

  // Gone, as unmarked in another tab: the window stays closed when the filing comes back.
  if (opening !== null && filing === undefined) setOpening(null);

  return {
    payments,
    open:
      opening === null || filing === undefined
        ? null
        : { opening, of: settlementOf(filing), books: slot.books, waits },
    close: () => {
      setOpening(null);
    },
    returnFocus: opener.onCloseAutoFocus,
  };
}
