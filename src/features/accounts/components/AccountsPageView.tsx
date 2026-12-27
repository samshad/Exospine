import { LoadError, TooLargeNotice } from '@/components/domain';
import { ALL_BOOKS_SCOPE } from '@/domain';
import { Button } from '@/components/ui/button';
import { modalState } from '@/shared/lib/modal-route';
import type { ReactNode } from 'react';
import { Link, useLocation } from 'react-router';

import { LOAD_FAILED_LIST_TEXT } from '../model/account-messages';
import type { AccountCardData } from '../model/account-cards';
import type { AccountsPageData } from '../model/accounts-page-data';
import { AccountCard } from './AccountCard';
import { CurrencyChips } from './CurrencyChips';

function CardList({ cards, page }: { cards: readonly AccountCardData[]; page: AccountsPageData }) {
  return (
    <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
      {cards.map((card) => (
        <AccountCard
          key={card.id}
          card={card}
          books={page.books}
          defaultAccountName={page.defaultAccountName}
          onMakePrimary={page.onMakePrimary}
          onClose={page.onCloseAccount}
        />
      ))}
    </ul>
  );
}

/** The Accounts Workspace: Active and Closed Accounts, or a friendly empty state. */
export function AccountsPageView({
  page,
  dialogs,
}: {
  page: AccountsPageData;
  dialogs?: ReactNode;
}) {
  const { active, closed } = page.cards;
  const isEmpty = active.length === 0 && closed.length === 0;
  const location = useLocation();
  const addAccount = (
    <Button asChild>
      <Link to="/accounts/new" state={modalState(location)}>
        Add Account
      </Link>
    </Button>
  );

  return (
    <section className="flex flex-col gap-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex flex-col gap-1">
          <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">
            Your accounts
          </p>
          <h1 className="text-[28px] leading-tight font-semibold">Accounts</h1>
          <p className="text-sm text-muted-foreground">
            Each currency stays separate. Closed accounts stay saved for your entries.
          </p>
        </div>
        <div className="flex gap-2">
          <Button asChild variant="outline">
            <Link to="/accounts/manage">Manage & Reorder</Link>
          </Button>
          {addAccount}
        </div>
      </header>
      {page.tooLarge && <TooLargeNotice scope={ALL_BOOKS_SCOPE} />}
      {page.status === 'error' && (
        <LoadError message={LOAD_FAILED_LIST_TEXT} onRetry={page.retry} />
      )}
      {page.status === 'ready' && (
        <CurrencyChips
          currencies={page.cards.currencies}
          selected={page.currency}
          onTap={page.onTapCurrency}
          onShowAll={page.onShowAllCurrencies}
        />
      )}
      {page.status === 'ready' && isEmpty && page.currency !== null && (
        <div className="flex flex-col items-center gap-3 rounded-md border px-4 py-12 text-center">
          <p className="font-medium">No accounts in this currency</p>
          <p className="text-sm text-muted-foreground">
            Clear the currency filter to inspect all active and closed accounts.
          </p>
          <Button type="button" variant="outline" onClick={page.onShowAllCurrencies}>
            Show all currencies
          </Button>
        </div>
      )}
      {page.status === 'ready' && isEmpty && page.currency === null && (
        <div className="flex flex-col items-center gap-3 rounded-md border px-4 py-12 text-center">
          <p className="font-medium">No accounts yet</p>
          <p className="text-sm text-muted-foreground">
            Create an account for chequing, credit cards, or foreign currency balances.
          </p>
          {addAccount}
        </div>
      )}
      {page.status === 'ready' && active.length > 0 && (
        <div className="flex flex-col gap-3">
          <div className="flex flex-wrap items-baseline gap-x-3">
            <h2 className="text-xl font-semibold">Active Accounts</h2>
            <p className="text-sm text-muted-foreground">Click any account to see its entries.</p>
          </div>
          <CardList cards={active} page={page} />
        </div>
      )}
      {page.status === 'ready' && closed.length > 0 && (
        <div className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Closed Accounts</h2>
          <p className="text-sm wrap-anywhere text-muted-foreground">
            Closed accounts are read-only so your past entries stay safe. You can still view entries
            or copy them to {page.defaultAccountName}.
          </p>
          <CardList cards={closed} page={page} />
        </div>
      )}
      {dialogs}
    </section>
  );
}
