import { type Account, ACCOUNT_PLACEHOLDER, type AccountId, type CurrencyCode } from '@/domain';

import { SelectGroup, SelectItem, SelectLabel } from '../ui/select';
import { SelectField } from './SelectField';

const OPEN_ACCOUNTS_TEXT = 'Open Accounts';
const CLOSED_ACCOUNTS_TEXT = 'Archived / Closed Accounts';

interface AccountPickerProps {
  accounts: readonly Account[];
  value: AccountId | null;
  onChange: (id: AccountId) => void;
  /** When given, only Accounts in this currency are offered. */
  currency?: CurrencyCode;
  /** Defaults to "Account"; a Transfer uses "From" and "To". */
  label?: string;
  error?: string;
  /** Shown with no Account chosen; defaults to 'Choose an account'. */
  placeholder?: string;
  /** Also lists closed Accounts, under their own heading, so a closed one can still be reviewed. */
  withClosed?: boolean;
}

const itemOf = (account: Account) => (
  <SelectItem key={account.id} value={account.id}>
    {account.name} · {account.currency}
  </SelectItem>
);

/** A dropdown of open Accounts, each shown as `Cash · CAD`; `withClosed` adds the closed ones in a second group. */
export function AccountPicker({
  accounts,
  value,
  onChange,
  currency,
  label = 'Account',
  error,
  placeholder = ACCOUNT_PLACEHOLDER,
  withClosed = false,
}: AccountPickerProps) {
  const inCurrency = accounts.filter(
    (account) => currency === undefined || account.currency === currency,
  );
  const open = inCurrency.filter((account) => !account.isClosed);
  const closed = withClosed ? inCurrency.filter((account) => account.isClosed) : [];
  const offered = [...open, ...closed];

  return (
    <SelectField
      label={label}
      placeholder={placeholder}
      value={value ?? ''}
      error={error}
      onValueChange={(id) => {
        const chosen = offered.find((account) => account.id === id);
        if (chosen) onChange(chosen.id);
      }}
    >
      {withClosed ? (
        <>
          {open.length > 0 && (
            <SelectGroup>
              <SelectLabel>{OPEN_ACCOUNTS_TEXT}</SelectLabel>
              {open.map(itemOf)}
            </SelectGroup>
          )}
          {closed.length > 0 && (
            <SelectGroup>
              <SelectLabel>{CLOSED_ACCOUNTS_TEXT}</SelectLabel>
              {closed.map(itemOf)}
            </SelectGroup>
          )}
        </>
      ) : (
        open.map(itemOf)
      )}
    </SelectField>
  );
}
