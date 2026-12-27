import { BookPicker, ColourSwatches, CurrencyPicker, useFormatting } from '@/components/domain';
import { Input } from '@/components/ui/input';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { ACCOUNT_TYPES, type AccountType, isBookPickerShown, parseCurrencyCode } from '@/domain';

import type { AccountEditorData } from '../model/account-editor-data';
import { LOCKED_CURRENCY_REASON } from '../model/account-messages';
import { ACCOUNT_TYPE_LABELS } from '../model/account-type-labels';
import { BalanceFields } from './BalanceFields';

const LABEL = 'text-sm font-medium';

function ErrorText({ id, text }: { id: string; text: string | undefined }) {
  if (text === undefined) return null;
  return (
    <p id={id} className="text-sm text-destructive">
      {text}
    </p>
  );
}

/** The fields of the Account editor, top to bottom. */
export function AccountEditorFields({ data }: { data: AccountEditorData }) {
  const { registry } = useFormatting();
  const { form, errors, change } = data;
  const readOnly = data.mode === 'info';
  const parsedCurrency = parseCurrencyCode(form.currency);
  const info = parsedCurrency.ok ? registry.find(parsedCurrency.value) : null;
  const defaultBook =
    form.defaultBookId === null
      ? null
      : (data.books.find((book) => book.id === form.defaultBookId) ?? null);
  const defaultBookText =
    defaultBook === null
      ? 'Follow current book'
      : defaultBook.isArchived
        ? `${defaultBook.name} · Archived`
        : defaultBook.name;
  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1.5">
        <label htmlFor="account-name" className={LABEL}>
          Name
        </label>
        <Input
          id="account-name"
          maxLength={100}
          disabled={readOnly}
          value={form.name}
          aria-invalid={errors.name === undefined ? undefined : true}
          aria-describedby={errors.name === undefined ? undefined : 'account-name-error'}
          onChange={(event) => {
            change({ name: event.target.value });
          }}
        />
        <ErrorText id="account-name-error" text={errors.name} />
      </div>
      <div className="space-y-1.5">
        <label htmlFor="account-type" className={LABEL}>
          Account type
        </label>
        <Select
          value={form.type}
          disabled={readOnly}
          onValueChange={(type) => {
            change({ type: type as AccountType });
          }}
        >
          <SelectTrigger id="account-type" className="w-full">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            {ACCOUNT_TYPES.map((type) => (
              <SelectItem key={type} value={type}>
                {ACCOUNT_TYPE_LABELS[type]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
      <div className="space-y-1.5">
        <label htmlFor="account-last4" className={LABEL}>
          Last 4 digits
        </label>
        <Input
          id="account-last4"
          inputMode="numeric"
          maxLength={4}
          disabled={readOnly}
          value={form.last4}
          aria-invalid={errors.last4 === undefined ? undefined : true}
          aria-describedby={errors.last4 === undefined ? undefined : 'account-last4-error'}
          onChange={(event) => {
            change({ last4: event.target.value });
          }}
        />
        <ErrorText id="account-last4-error" text={errors.last4} />
      </div>
      <div className="space-y-1.5">
        <span className={LABEL}>Currency</span>
        {readOnly || data.currencyLocked ? (
          <>
            <p className="rounded-md border px-3 py-2 text-sm">
              <span className="font-mono">{form.currency}</span>
              {info?.ok === true && <span className="ml-3">{info.value.name}</span>}
            </p>
            {data.currencyLocked && !readOnly && (
              <p className="text-sm text-muted-foreground">{LOCKED_CURRENCY_REASON}</p>
            )}
          </>
        ) : (
          <CurrencyPicker
            currencies={data.currencyChoices}
            value={parsedCurrency.ok ? parsedCurrency.value : null}
            onChange={(code) => {
              change({ currency: code });
            }}
          />
        )}
      </div>
      {readOnly ? (
        isBookPickerShown(data.books, form.defaultBookId) && (
          <div className="space-y-1.5">
            <span className={LABEL}>Default book</span>
            <p className="rounded-md border px-3 py-2 text-sm">{defaultBookText}</p>
          </div>
        )
      ) : (
        <BookPicker
          allowFollow
          label="Default book"
          books={data.books}
          value={form.defaultBookId}
          onChange={(defaultBookId) => {
            change({ defaultBookId });
          }}
        />
      )}
      <div className="space-y-1.5">
        <span className={LABEL}>Colour</span>
        <ColourSwatches
          value={form.colour}
          disabled={readOnly}
          onChange={(colour) => {
            change({ colour });
          }}
        />
      </div>
      {data.mode === 'new' && <BalanceFields data={data} />}
    </div>
  );
}
