import { HeldHeight } from '@/components/domain/HeldHeight';
import {
  LoadError,
  MoneyAmount,
  TooLargeNotice,
  totalAmountText,
  useFormatting,
} from '@/components/domain';
import { isLongAmount } from '@/components/domain/long-amount';
import { ALL_BOOKS_SCOPE, EMPTY_FILTER } from '@/domain';
import { PeriodPicker } from '@/components/domain/period/PeriodPicker';
import type { PeriodPickerState } from '@/components/domain/period/use-period-picker';
import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import { newEntryPath } from '@/shared/lib/new-entry-address';
import { cn } from 'cn';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import type { AccountDetailsData } from '../model/account-details-data';
import { DETAILS_LOAD_FAILED_TEXT } from '../model/account-messages';
import { AccountActions } from './AccountActions';
import { AccountEntriesList } from './AccountEntriesList';
import { AccountTotals } from './AccountTotals';
import { CategoryBreakdown } from './CategoryBreakdown';

/** One Account's page: balance, period totals, Categories and actions. */
export function AccountDetailsView({
  data,
  picker,
  dialogs,
}: {
  data: AccountDetailsData;
  picker: PeriodPickerState;
  /** Dialogs opened from the page; the container supplies them. */
  dialogs?: ReactNode;
}) {
  const location = useLocation();
  const { settings, findCurrency } = useFormatting();
  const balanceText = totalAmountText(data.balance, findCurrency(data.currency), { settings });
  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Account
          </p>
          <h1 className="text-[28px] leading-tight font-semibold wrap-anywhere">{data.name}</h1>
        </div>
        {!data.isClosed && (
          <Button asChild>
            <Link to={newEntryPath(data.id)} state={modalState(location)}>
              New Entry
            </Link>
          </Button>
        )}
      </header>
      {/* No dates: the balance counts every Entry of the Account. */}
      {data.tooLarge && (
        <TooLargeNotice
          scope={ALL_BOOKS_SCOPE}
          filter={{ ...EMPTY_FILTER, accountIds: [data.account.id] }}
        />
      )}
      {data.status === 'error' ? (
        <LoadError message={DETAILS_LOAD_FAILED_TEXT} onRetry={data.retry} />
      ) : (
        <>
          <PeriodPicker picker={picker} />
          <div className="flex flex-col gap-1">
            <MoneyAmount
              value={data.balance}
              currency={data.currency}
              className={cn(
                'text-4xl font-semibold',
                isLongAmount(balanceText) && 'max-sm:text-2xl',
              )}
            />
            <p className="text-sm text-muted-foreground">Balance</p>
          </div>
          <AccountActions data={data} />
          <HeldHeight loading={data.status === 'loading'} className="flex flex-col gap-6">
            {data.totals !== null && (
              <AccountTotals totals={data.totals} currency={data.currency} />
            )}
            <CategoryBreakdown data={data} />
            <AccountEntriesList data={data} />
          </HeldHeight>
        </>
      )}
      {dialogs}
    </section>
  );
}

/** Shown when the address names no Account. */
export function AccountNotFoundView() {
  return (
    <section className="flex flex-col items-start gap-3">
      <p>Could not open the account.</p>
      <Button asChild variant="outline">
        <Link to="/accounts">Back to accounts</Link>
      </Button>
    </section>
  );
}
