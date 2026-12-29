import { AccountPicker, AmountInput, BookPicker, DateField, NoteField } from '@/components/domain';
import { Input } from '@/components/ui/input';
import {
  type CurrencyInfo,
  onlyCurrencyAccountsText,
  TRANSFER_FROM_TEXT,
  TRANSFER_TO_TEXT,
  withoutSignJoiner,
} from '@/domain';
import type { ReactNode } from 'react';

import type { SectionSlot } from '../model/sections/section-model';
import type { TransferEditorData } from '../model/transfer-editor-data';
import { TITLE_PLACEHOLDER } from '../model/entry-messages';
import { EntryTimeField } from './EntryTimeField';

const LABEL = 'text-sm font-medium';

/** The Transfer form's fields: From, To, amount, date, time, title and note. */
export function TransferFields({
  data,
  currency,
  slot,
}: {
  data: TransferEditorData;
  currency: CurrencyInfo;
  slot: (name: SectionSlot) => ReactNode;
}) {
  const { form, errors, change, targets } = data;
  const fromCode = data.accounts.find((account) => account.id === form.fromId)?.currency;
  return (
    <>
      <div data-field="from">
        <AccountPicker
          label={TRANSFER_FROM_TEXT}
          accounts={data.accounts}
          value={form.fromId}
          onChange={data.changeFrom}
          {...(errors.account === undefined ? {} : { error: errors.account })}
        />
      </div>
      <div data-field="to" className="space-y-1.5">
        <AccountPicker
          label={TRANSFER_TO_TEXT}
          accounts={targets}
          value={form.toId}
          onChange={(toId) => {
            change({ toId });
          }}
          {...(errors.toAccount === undefined ? {} : { error: errors.toAccount })}
        />
        {fromCode !== undefined && (
          <p className="text-sm text-muted-foreground">
            {targets.length === 0
              ? `No other open ${fromCode} Account to move money to.`
              : onlyCurrencyAccountsText(fromCode)}
          </p>
        )}
      </div>
      <AmountInput
        id="transfer-amount"
        value={form.amountText}
        onChange={(amountText) => {
          change({ amountText });
        }}
        currency={currency}
        {...(errors.amount === undefined ? {} : { error: errors.amount })}
      />
      {slot('afterAmount')}
      <DateField
        value={form.occurredOn}
        today={data.today}
        futureNote
        onChange={(occurredOn) => {
          change({ occurredOn });
        }}
      />
      <EntryTimeField
        timeOfDay={form.timeOfDay}
        onChange={(timeOfDay) => {
          change({ timeOfDay });
        }}
        onEditTime={data.editTime}
      />
      <div className="space-y-1.5">
        <label htmlFor="transfer-title" className={LABEL}>
          Title (optional)
        </label>
        <Input
          id="transfer-title"
          maxLength={500}
          placeholder={TITLE_PLACEHOLDER}
          value={form.title}
          onChange={(event) => {
            change({ title: withoutSignJoiner(event.target.value) });
          }}
        />
      </div>
      {data.showBooks && (
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div data-field="from-book">
            <BookPicker
              label="From Book"
              books={data.books}
              value={data.fromBook}
              onChange={(fromBookId) => {
                change({ fromBookId });
              }}
              {...(errors.book === undefined ? {} : { error: errors.book })}
            />
          </div>
          <div data-field="to-book">
            <BookPicker
              label="To Book"
              books={data.books}
              value={data.toBook}
              onChange={(toBookId) => {
                change({ toBookId });
              }}
              {...(errors.toBook === undefined ? {} : { error: errors.toBook })}
            />
          </div>
        </div>
      )}
      {slot('details')}
      <div className="space-y-1.5">
        <NoteField
          id="transfer-note"
          value={form.note}
          onChange={(note) => {
            change({ note });
          }}
        />
      </div>
      {errors.general !== undefined && (
        <p className="text-sm text-destructive" role="alert">
          {errors.general}
        </p>
      )}
    </>
  );
}
