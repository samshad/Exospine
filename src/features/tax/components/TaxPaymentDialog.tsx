import {
  AccountPicker,
  BookPicker,
  DateField,
  EditorDialog,
  NoteField,
  TouchedAmountField,
} from '@/components/domain';
import { KeptLine } from '@/components/domain/KeptLine';
import { useKeptFocus } from '@/shared/hooks/use-kept-focus';
import {
  type Account,
  ACCOUNT_PLACEHOLDER,
  type AccountId,
  type Book,
  BOOK_PLACEHOLDER,
  type BookId,
  type CivilDate,
  type CurrencyInfo,
  type Direction,
  formatDateRange,
  type TaxFiling,
  NOT_EXPENSES_TEXT,
} from '@/domain';
import { type ComponentProps, useRef } from 'react';

import { recordText } from '../model/tax-payment-texts';

const ERROR = 'text-sm text-destructive';

export interface TaxPaymentDialogData {
  readonly today: CivilDate;
  readonly date: CivilDate;
  readonly currency: CurrencyInfo | null;
  readonly amountText: string;
  readonly amountError: string | undefined;
  readonly accounts: readonly Account[];
  readonly accountId: AccountId | null;
  readonly books: readonly Book[];
  readonly bookId: BookId | null;
  readonly bookAsked: boolean;
  readonly note: string;
  readonly accountMissing: boolean;
  readonly bookMissing: boolean;
  readonly noAccount: boolean;
  readonly locked: boolean;
  readonly kept: boolean;
  readonly unsavedCount: number;
  readonly editor: ComponentProps<typeof EditorDialog>['editor'];
  readonly change: (patch: {
    accountId?: AccountId;
    bookId?: BookId;
    amountText?: string;
    date?: CivilDate;
    note?: string;
  }) => void;
}

interface TaxPaymentDialogProps {
  direction: Direction;
  filing: TaxFiling;
  /** Which of several filings the payment is for; null: no line. */
  which: string | null;
  data: TaxPaymentDialogData;
  onCloseAutoFocus: ComponentProps<typeof EditorDialog>['onCloseAutoFocus'];
}

export function TaxPaymentDialog({
  direction,
  filing,
  which,
  data,
  onCloseAutoFocus,
}: TaxPaymentDialogProps) {
  const formRef = useRef<HTMLFormElement>(null);
  // A kept save turns the fields off: the focus waits on the line that says why.
  const keptLine = useKeptFocus(data.locked, data.kept, () => {
    formRef.current?.querySelector<HTMLElement>('#tax-payment-amount')?.focus();
  });
  return (
    <EditorDialog
      title={recordText(direction)}
      loadFailed={null}
      closeLabel="Close"
      editor={data.editor}
      saveBlocked={data.kept || data.noAccount || data.books.length === 0}
      formRef={formRef}
      fallbackFocus="#tax-payment-amount"
      pressGuard
      closeOnOutsidePress={false}
      onCloseAutoFocus={onCloseAutoFocus}
    >
      <p>{formatDateRange(filing.periodStart, filing.periodEnd)}</p>
      {which !== null && <p>{which}</p>}
      <fieldset disabled={data.locked} className="flex min-w-0 flex-col gap-4">
        <AccountPicker
          accounts={data.accounts}
          value={data.accountId}
          {...(data.accountMissing ? { error: ACCOUNT_PLACEHOLDER } : {})}
          onChange={(accountId) => {
            data.change({ accountId });
          }}
        />
        {data.currency !== null && (
          <TouchedAmountField
            id="tax-payment-amount"
            value={data.amountText}
            currency={data.currency}
            error={data.amountError}
            onChange={(amountText) => {
              data.change({ amountText });
            }}
          />
        )}
        <DateField
          value={data.date}
          today={data.today}
          onChange={(date) => {
            data.change({ date });
          }}
        />
        {data.bookAsked && data.books.length > 0 && (
          <BookPicker
            books={data.books}
            value={data.bookId}
            alwaysShown
            {...(data.bookMissing ? { error: BOOK_PLACEHOLDER } : {})}
            onChange={(bookId) => {
              data.change({ bookId });
            }}
          />
        )}
        {data.books.length === 0 && <p className={ERROR}>{BOOK_PLACEHOLDER}</p>}
        <div className="space-y-1.5">
          <NoteField
            id="tax-payment-note"
            placeholder={null}
            value={data.note}
            onChange={(note) => {
              data.change({ note });
            }}
          />
        </div>
      </fieldset>
      <p className="text-sm text-muted-foreground">{NOT_EXPENSES_TEXT}</p>
      <KeptLine kept={data.kept} unsavedCount={data.unsavedCount} ref={keptLine} />
    </EditorDialog>
  );
}
