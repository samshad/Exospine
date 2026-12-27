import { useFormatting, chartText } from '@/components/domain';
import { heldPayments } from '@/components/domain/held-payments';
import { useTaxEnabled } from '@/db';
import { TaxConvertRefusedError, useTaxPaid } from '@/db/tax';
import {
  type Account,
  ALL_BUSINESS_BOOKS_LABEL,
  type Book,
  canBecomeTaxPayment,
  type Category,
  type CurrencyCode,
  type Entry,
  filedNetTax,
  filingPeriodName,
  formatCivilDate,
  isTooLarge,
  paidLines,
  showsTaxPaymentButton,
  type TaxFiling,
  type TaxFilingId,
  taxPaymentPeriods,
  type TotalAmount,
  undoRefusedText,
} from '@/domain';
import { useHoldsAny } from '@/shared/hooks/use-held-saves';
import { DeclinedWriteError } from '@/shared/lib/retrying-save';
import { PAGE_UNCHECKED_TEXT } from '@/shared/lib/unchecked-text';
import { showUndoToast } from '@/shared/lib/undo-toast';
import { useState } from 'react';
import { toast } from 'sonner';

import {
  CHANGED_TEXT,
  CHOOSE_PERIOD_TEXT,
  FAILED_TEXT,
  HAS_TAX_TEXT,
  leftText,
  MADE_TEXT,
  NO_PERIOD_TEXT,
  type TaxConvert,
} from '../model/tax-convert';
import { undoFailedMessage } from './undo-failed-message';
import { useMakeTaxPayment } from './use-make-tax-payment';
import type { SavingSession } from './use-saving-session';

type Make = ReturnType<typeof useMakeTaxPayment>;
type Made = Extract<Awaited<ReturnType<Make['make']>>, { kind: 'made' }>['undo'];

/** The toast after it is stored, and its Undo. */
function useMadeToast() {
  const { undo } = useMakeTaxPayment((late) => {
    if (late.kind === 'changed') toast.error(undoRefusedText('changed'));
  });
  return (made: Made) => {
    showUndoToast(MADE_TEXT, {
      undo: async () => {
        const result = await undo(made);
        if (result.kind === 'changed') throw new TaxConvertRefusedError('changed');
      },
      failedMessage: (error) =>
        error instanceof TaxConvertRefusedError
          ? undoRefusedText('changed')
          : undoFailedMessage(error),
      uncheckedMessage: PAGE_UNCHECKED_TEXT,
    });
  };
}

/** The row and "Paid" as they were at the press of Save. */
interface PressedPayment {
  row: Entry;
  paid: ReturnType<typeof useTaxPaid>['data'];
}

/**
 * Holds the press above the editor's form, because the row is stored before the editor closes.
 * `shownRow` draws the form; `stored` stays live, for what writes.
 */
export function usePressedPayment(stored: Entry | null) {
  const [pressed, setPressed] = useState<PressedPayment | null>(null);
  return {
    stored,
    shownRow: pressed?.row ?? stored,
    convert: { stored, pressed, onPress: setPressed },
  };
}

/** Container for "Make it a tax payment" (#706): the button of a saved Entry and its window. */
export function useTaxConvert({
  stored,
  pressed,
  onPress,
  accounts,
  categories,
  books,
  filings,
  session,
  dirty,
  onConverting,
}: {
  stored: Entry | null;
  /** Held above the editor's form, which draws it too; null before the press and after a failure. */
  pressed: PressedPayment | null;
  onPress: (pressed: PressedPayment | null) => void;
  accounts: readonly Account[];
  categories: readonly Category[];
  books: readonly Book[];
  filings: readonly TaxFiling[];
  session: SavingSession;
  dirty: boolean;
  /**
   * True from the press of Save until it has failed: the stored row is a tax payment before the
   * editor closes, and it must not change into that payment's editor meanwhile.
   */
  onConverting: (converting: boolean) => void;
}): TaxConvert {
  const { settings, findCurrency } = useFormatting();
  const enabled = useTaxEnabled().data === true;
  useHoldsAny(
    heldPayments,
    filings.map((filing) => filing.id),
  );
  const [opened, setOpened] = useState<{ from: HTMLElement } | null>(null);
  // Only the window shows it; the button needs the filed periods alone.
  const paid = useTaxPaid(opened !== null);
  const [picked, setPicked] = useState<TaxFilingId | null>(null);
  const [error, setError] = useState(false);
  const showMade = useMadeToast();
  const { make } = useMakeTaxPayment((late) => {
    if (late.kind === 'made') showMade(late.undo);
    else if (late.kind === 'changed') toast.error(CHANGED_TEXT);
  });

  // While it saves, the window and the Entry form behind it keep the row as it was pressed.
  const row = pressed?.row ?? stored;
  if (row === null || !enabled) return { button: null, window: null, row };

  const paidSums = pressed === null ? paid.data : pressed.paid;
  const { periods, ticked } = taxPaymentPeriods({
    entry: row,
    filings,
    paid: paidSums ?? new Map(),
    waiting: { has: (id) => heldPayments.holdsAny([id]) },
  });
  const block = canBecomeTaxPayment(row, { accounts, categories });
  const offered = showsTaxPaymentButton(block, row.bookId, periods.length);
  // A picked period that is gone is asked for again: no other is ticked in its place.
  const listed = periods.some(({ filing }) => filing.id === picked) ? picked : null;
  const suggested = paidSums === undefined ? null : ticked;
  const chosen = picked === null ? suggested : listed;
  const money = (currency: CurrencyCode, amount: TotalAmount) =>
    chartText(findCurrency(currency), settings).amountText(amount);

  const unlatch = () => {
    onPress(null);
    onConverting(false);
  };
  const save = () => {
    if (session.locked()) return;
    if (chosen === null) {
      setError(true);
      return;
    }
    // Kept as chosen: a held filing is no longer ticked beforehand.
    setPicked(chosen);
    onPress({ row, paid: paidSums });
    onConverting(true);
    session.run(
      async () => {
        const result = await make({ entry: row, filingId: chosen });
        if (result.kind === 'changed') throw new TaxConvertRefusedError('changed');
        return result.undo;
      },
      showMade,
      (failure) => {
        if (failure instanceof DeclinedWriteError) {
          unlatch();
          return;
        }
        const waits = session.wait(failure, {
          close: true,
          // The write's `onLate` says it.
          landed: () => undefined,
          refused: (reason) => {
            unlatch();
            if (reason !== null) toast.error(reason);
          },
          uncheckedText: PAGE_UNCHECKED_TEXT,
        });
        if (waits) return;
        unlatch();
        const changed = failure instanceof TaxConvertRefusedError && failure.reason === 'changed';
        toast.error(changed ? CHANGED_TEXT : FAILED_TEXT);
      },
    );
  };

  return {
    row,
    button: offered
      ? {
          dirty,
          open: (from) => {
            setPicked(null);
            setError(false);
            setOpened({ from });
          },
        }
      : null,
    window:
      opened === null
        ? null
        : {
            amountText: money(row.currency, row.amount),
            dateText: formatCivilDate(row.occurredOn),
            onlyText:
              block === 'has-tax' ? HAS_TAX_TEXT : periods.length === 0 ? NO_PERIOD_TEXT : null,
            periods: periods.map(({ filing, figures, paid: sums }) => ({
              id: filing.id,
              name: filingPeriodName(filing),
              bookName:
                filing.bookId === null
                  ? ALL_BUSINESS_BOOKS_LABEL
                  : (books.find((book) => book.id === filing.bookId)?.name ?? ''),
              lines:
                paidSums === undefined
                  ? []
                  : [
                      ...paidLines({ figures, paid: sums }, { format: money }),
                      ...(figures ?? []).flatMap((figure) => {
                        const net = filedNetTax(figure);
                        const open =
                          !isTooLarge(net) &&
                          net > 0 &&
                          !sums.some((one) => one.currency === figure.currency);
                        return open ? [leftText(money(figure.currency, net))] : [];
                      }),
                    ],
            })),
            picked: chosen,
            error: error && chosen === null ? CHOOSE_PERIOD_TEXT : null,
            pick: setPicked,
            editor: {
              status: 'ready',
              saving: session.shown.saving,
              save,
              cancel: () => {
                if (session.shown.saving) session.shown.cancel();
                else setOpened(null);
              },
              discard: session.shown.discard,
              keptSave: session.shown.kept,
            },
            returnFocus: () => {
              if (opened.from.isConnected) opened.from.focus();
            },
          },
  };
}
