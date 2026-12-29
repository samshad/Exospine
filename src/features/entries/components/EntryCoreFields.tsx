import { AccountPicker, AmountInput, DateField } from '@/components/domain';
import { Input } from '@/components/ui/input';
import { type CurrencyInfo, directionFor } from '@/domain';
import type { ReactNode } from 'react';

import { EditableGroup } from './EditableGroup';
import { EntryTimeField } from './EntryTimeField';
import { TitleSuggestions } from './TitleSuggestions';
import type { EntryEditorData } from '../model/entry-editor-data';
import type { SectionSlot } from '../model/sections/section-model';
import { ACCOUNT_MISSING_TEXT, TITLE_PLACEHOLDER } from '../model/entry-messages';

const LABEL = 'text-sm font-medium';

/** The core fields of the Entry editor: amount, date, title and Account (the frame draws the mode row). */
export function EntryCoreFields({
  data,
  currency,
  slot,
}: {
  data: EntryEditorData;
  currency: CurrencyInfo;
  slot: (name: SectionSlot) => ReactNode;
}) {
  const { form, errors, change, view } = data;
  return (
    <>
      <EditableGroup view={view} field="amount">
        <AmountInput
          id="entry-amount"
          value={form.amountText}
          onChange={(amountText) => {
            change({ amountText });
          }}
          currency={currency}
          direction={directionFor(form.mode, form.isRefund)}
          {...(errors.amount === undefined ? {} : { error: errors.amount })}
        />
      </EditableGroup>
      {slot('afterAmount')}
      <EditableGroup view={view} field="occurredOn">
        <div data-field="date">
          <DateField
            value={form.occurredOn}
            today={data.today}
            futureNote
            onChange={(date) => {
              change({ occurredOn: date });
            }}
            {...(errors.date === undefined ? {} : { error: errors.date })}
          />
        </div>
      </EditableGroup>
      <EntryTimeField
        timeOfDay={form.timeOfDay}
        onChange={(timeOfDay) => {
          change({ timeOfDay });
        }}
        onEditTime={data.editTime}
        timeEditable={view.editable.has('timeOfDay')}
        originalDateEditable={view.originalDate.has('occurredOn')}
        {...(data.canUseOriginalDate ? { onUseOriginal: data.restoreOriginalDate } : {})}
      />
      <EditableGroup view={view} field="title">
        <div className="space-y-1.5">
          <label htmlFor="entry-title" className={LABEL}>
            Title (optional)
          </label>
          <Input
            id="entry-title"
            maxLength={500}
            placeholder={TITLE_PLACEHOLDER}
            value={form.title}
            onChange={(event) => {
              data.changeTitle(event.target.value);
            }}
          />
          <TitleSuggestions suggestions={data.titleSuggestions} onPick={data.changeTitle} />
        </div>
      </EditableGroup>
      <EditableGroup view={view} field="account">
        <div data-field="account">
          <AccountPicker
            accounts={data.accounts}
            value={form.accountId}
            {...(data.accountMissing && form.accountId === null
              ? { placeholder: ACCOUNT_MISSING_TEXT }
              : {})}
            {...(data.accountCurrency === undefined ? {} : { currency: data.accountCurrency })}
            onChange={data.changeAccount}
            {...(errors.account === undefined ? {} : { error: errors.account })}
          />
        </div>
      </EditableGroup>
    </>
  );
}
