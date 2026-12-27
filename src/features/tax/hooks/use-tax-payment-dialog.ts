import { useFormatting, useOpenedOnToday } from '@/components/domain';
import { holdPayment } from '@/components/domain/held-payments';
import { useAccounts, useBooks, useSaveEntry, useSaveState } from '@/db';
import { useTaxPaid } from '@/db/tax';
import {
  type AccountId,
  AMOUNT_NOT_POSITIVE_TEXT,
  amountMessage,
  type Book,
  type BookId,
  type CivilDate,
  type CurrencyCode,
  type Direction,
  type Entry,
  type EntryId,
  entryDefaults,
  evaluateAmountExpression,
  formatAmount,
  utcMillis,
  validateTaxSettlement,
} from '@/domain';
import { useEditorSession } from '@/shared/hooks/use-editor-session';
import { useKeptSave } from '@/shared/hooks/use-kept-save';
import { NOT_SAVED_TEXT, SAVED_TEXT } from '@/shared/lib/common-texts';
import { deviceNow } from '@/shared/lib/device-clock';
import { toastIfNotKept } from '@/shared/lib/retrying-save';
import { useState } from 'react';
import { toast } from 'sonner';

import { prefillAmount, settlementBooks, type SettlementFiling } from '../model/tax-payment';
import { settlementTitle } from '../model/tax-payment-texts';

/** One opening of the window, taken in the click. */
export interface PaymentOpening {
  readonly id: EntryId;
  readonly filingId: SettlementFiling['filing']['id'];
  readonly direction: Direction;
}

interface Edits {
  readonly amountText?: string;
  readonly accountId?: AccountId;
  readonly bookId?: BookId;
  /** The amount as it was sent, typed or filled in. */
  readonly sent?: { readonly text: string; readonly currency: CurrencyCode };
  readonly date?: CivilDate;
  readonly note?: string;
}

/** `of` is the filing as it is now, so another payment saved meanwhile changes what is left. While one
 * `waits` to be saved, what is left is not known and no amount is filled in. */
export function useTaxPaymentDialog(
  { id, direction }: PaymentOpening,
  of: SettlementFiling,
  books: readonly Book[],
  waits: boolean,
  onClose: () => void,
) {
  const { findCurrency, marks } = useFormatting();
  const accounts = useAccounts();
  const storedBooks = useBooks();
  const paid = useTaxPaid();
  const { today, openedOn } = useOpenedOnToday();
  const { mutateAsync } = useSaveEntry();
  const session = useEditorSession(onClose, false);
  const { kept, keep } = useKeptSave();
  const { unsavedCount } = useSaveState();
  const [edits, setEdits] = useState<Edits>({});
  const [tried, setTried] = useState(false);

  const { books: offered, elsewhere } = settlementBooks(of.filing.bookId, books);
  const open = (accounts.data ?? []).filter((account) => !account.isClosed);
  // The first Account that has something to prefill, else the first one.
  const first =
    open.find((account) => prefillAmount(of, account.currency, direction) !== null) ?? open[0];
  // Fixed once chosen: an Account that closes later is refused, never swapped.
  if (first !== undefined && edits.accountId === undefined) {
    setEdits((existing) => ({ accountId: first.id, ...existing }));
  }
  const accountId = edits.accountId ?? null;
  // One closed or deleted meanwhile is no choice any more: its field is empty and says so.
  const account = open.find((one) => one.id === accountId) ?? null;
  // The amount stays in view, in its currency, when the Account it was sent with has gone.
  const shown = account?.currency ?? edits.sent?.currency;
  const currency = shown === undefined ? null : findCurrency(shown);
  const prefill = account === null || waits ? null : prefillAmount(of, account.currency, direction);
  // What was sent for one currency is no amount in another.
  const sentText = edits.sent?.currency === shown ? edits.sent?.text : undefined;
  const amountText =
    edits.amountText ??
    sentText ??
    (prefill === null || currency === null ? '' : formatAmount(prefill, currency, marks));
  // The only Book is taken once, so that one archived meanwhile leaves the field empty too. One
  // the filing does not cover is never taken: the person must see where the payment goes.
  const only = !elsewhere && offered.length === 1 ? offered[0]?.id : undefined;
  if (only !== undefined && edits.bookId === undefined) {
    setEdits((existing) => ({ bookId: only, ...existing }));
  }
  const bookId = offered.find((book) => book.id === edits.bookId)?.id ?? null;
  const date = edits.date ?? openedOn;
  const read = currency === null ? null : evaluateAmountExpression(amountText, currency, marks);

  let amountError: string | undefined;
  if (read !== null && currency !== null && !read.ok) {
    amountError =
      read.error === 'empty' || read.error === 'not-above-zero'
        ? AMOUNT_NOT_POSITIVE_TEXT
        : amountMessage(read.error, currency, marks);
  }

  const change = (patch: Edits) => {
    setEdits((existing) => ({ ...existing, ...patch }));
  };

  const save = () => {
    if (session.submitting.current || kept) return;
    setTried(true);
    if (account === null || bookId === null || !read?.ok) return;
    const now = utcMillis(deviceNow());
    const entry: Entry = {
      ...entryDefaults(now),
      id,
      accountId: account.id,
      categoryId: null,
      subcategoryId: null,
      kind: 'tax-settlement',
      direction,
      status: 'posted',
      amount: read.value.amount,
      currency: account.currency,
      occurredOn: date,
      title: settlementTitle(direction, of.filing),
      note: edits.note ?? '',
      bookId,
      taxFilingId: of.filing.id,
    };
    const context = { accounts: accounts.data ?? [], books, stored: null };
    if (!validateTaxSettlement(entry, context).ok) {
      toast.error(NOT_SAVED_TEXT);
      return;
    }
    // What is sent stays in the form: the payment itself changes what is left once it is stored.
    change({ sent: { text: amountText, currency: account.currency } });
    session.run(
      () =>
        holdPayment(
          of.filing.id,
          mutateAsync({ entry, isNew: true, next: [], learned: null }),
          paid.refetch,
        ),
      () => {
        toast(SAVED_TEXT);
      },
      (error) => {
        // Kept by the Save Tracker: the window stays locked until the retry has closed it (#700).
        const landed = () => {
          session.saved.current = true;
          onClose();
          toast(SAVED_TEXT);
        };
        if (keep(error, landed)) return;
        toastIfNotKept(error, NOT_SAVED_TEXT);
        // Read again, so that a choice that is gone shows as gone.
        void accounts.refetch();
        void storedBooks.refetch();
      },
    );
  };

  return {
    today,
    date,
    currency,
    amountText,
    accounts: accounts.data ?? [],
    accountId,
    books: offered,
    bookId,
    /** The Book is asked for: a choice, a gone one, or one the filing does not cover. */
    bookAsked: elsewhere || offered.length > 1 || bookId === null,
    note: edits.note ?? '',
    amountError: tried ? amountError : undefined,
    accountMissing: account === null && (tried || edits.accountId !== undefined),
    bookMissing: bookId === null && (tried || edits.bookId !== undefined),
    /** With no open Account there is nothing to save onto. */
    noAccount: accounts.data !== undefined && open.length === 0,
    /** Nothing can change while a save runs or waits to be saved. */
    locked: session.controls.saving || kept,
    kept,
    unsavedCount,
    change,
    editor: {
      status: accounts.data ? ('ready' as const) : ('loading' as const),
      save,
      ...session.controls,
    },
  };
}
