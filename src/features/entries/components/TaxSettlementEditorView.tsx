import { AccountPicker, AmountInput, DateField, NoteField } from '@/components/domain';
import { Input } from '@/components/ui/input';

import { footerActions, frameProps } from '../model/entry-editor-data';
import { EDIT_ENTRY_TEXT } from '../model/entry-messages';
import type { TaxSettlementEditorData } from '../model/tax-settlement-form';
import { EditableGroup } from './EditableGroup';
import { EditorFooter } from './EditorFooter';
import { EditorFrame } from './EditorFrame';
import { EntryTimeField } from './EntryTimeField';
import { EquivalentField } from './EquivalentField';

const FOCUS_TARGETS = {
  amount: '#entry-amount',
  date: '[data-field="date"] input',
  account: '[data-field="account"] [role="combobox"]',
  equivalent: '#entry-equivalent-amount',
};

const NONE = { context: [], afterAmount: [], details: [], moreOptions: [], beforeFooter: [] };
const unused = () => undefined;

/** "Edit entry" for a tax payment or refund: no Category, tax, Book or repeat (#706). */
export function TaxSettlementEditorView({
  data,
  direction,
}: {
  data: TaxSettlementEditorData;
  direction: 'inflow' | 'outflow';
}) {
  const { form, view, currency, errors, change } = data;
  return (
    <EditorFrame
      title={EDIT_ENTRY_TEXT}
      loadFailed={data.loadFailed}
      ready={data.ready && currency !== null}
      mode={{ tabs: null, text: view.modeText }}
      {...frameProps(data)}
      focusTargets={FOCUS_TARGETS}
      frame={{ sections: NONE, question: null }}
      footer={(returnFocus) => (
        <EditorFooter
          readOnly={view.readOnly}
          ready={data.ready}
          saving={data.saving}
          cancelDisabled={data.writing}
          showAddAnother={false}
          {...footerActions(view, {
            dirty: false,
            duplicate: unused,
            delete: data.delete,
            cancel: data.cancel,
            saveAndAddAnother: unused,
          })}
          returnFocus={returnFocus}
        />
      )}
    >
      {() =>
        form !== null &&
        currency !== null && (
          <>
            <EditableGroup view={view} field="amount">
              <AmountInput
                id="entry-amount"
                value={form.amountText}
                onChange={(amountText) => {
                  change({ amountText });
                }}
                currency={currency}
                direction={direction}
                {...(errors.amount === undefined ? {} : { error: errors.amount })}
              />
            </EditableGroup>
            {data.equivalent !== null && (
              // It is part of the amount, so it is on and off with it.
              <EditableGroup view={view} field="amount">
                <EquivalentField
                  value={form.equivalent}
                  onChange={(equivalent) => {
                    change({ equivalent });
                  }}
                  entryCurrency={currency}
                  choices={data.equivalent.choices}
                  mainCurrency={data.equivalent.mainCurrency}
                  {...(errors.equivalent === undefined ? {} : { error: errors.equivalent })}
                />
              </EditableGroup>
            )}
            <EditableGroup view={view} field="occurredOn">
              <div data-field="date">
                <DateField
                  value={form.occurredOn}
                  today={data.today}
                  onChange={(date) => {
                    change({ occurredOn: date });
                  }}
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
              onUseOriginal={data.restoreOriginalDate}
            />
            <EditableGroup view={view} field="title">
              <div className="space-y-1.5">
                <label htmlFor="entry-title" className="text-sm font-medium">
                  Title (optional)
                </label>
                <Input
                  id="entry-title"
                  maxLength={500}
                  value={form.title}
                  onChange={(event) => {
                    change({ title: event.target.value });
                  }}
                />
              </div>
            </EditableGroup>
            <EditableGroup view={view} field="account">
              <div data-field="account">
                <AccountPicker
                  accounts={data.accounts}
                  value={form.accountId}
                  currency={currency.code}
                  onChange={(accountId) => {
                    change({ accountId });
                  }}
                  {...(errors.account === undefined ? {} : { error: errors.account })}
                />
              </div>
            </EditableGroup>
            <EditableGroup view={view} field="note">
              <NoteField
                id="entry-note"
                value={form.note}
                onChange={(note) => {
                  change({ note });
                }}
              />
            </EditableGroup>
            {[errors.book, errors.general].map(
              (text) =>
                text !== undefined && (
                  <p key={text} className="text-sm text-destructive" role="alert">
                    {text}
                  </p>
                ),
            )}
          </>
        )
      }
    </EditorFrame>
  );
}
