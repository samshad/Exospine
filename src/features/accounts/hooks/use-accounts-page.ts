import {
  useAccounts,
  useAccountSummaries,
  useBooks,
  usePreselectedAccountId,
  useSetPrimaryAccount,
} from '@/db';
import {
  type AccountId,
  ALL_BOOKS_SCOPE,
  anyTooLarge,
  type BookScope,
  type CurrencyCode,
  DEFAULT_ACCOUNT_NAME,
} from '@/domain';
import { loadState } from '@/shared/lib/load-status';
import { useCallback, useMemo, useState } from 'react';
import { useSearchParams } from 'react-router';

import { buildAccountCards } from '../model/account-cards';
import type { AccountsPageData } from '../model/accounts-page-data';
import { chosenCurrency, nextCurrencyParam } from '../model/currency-filter';
import { forgetPrimaryMove } from './primary-move';

function baseOptions(scope: BookScope) {
  return { currency: null, scope, preselectedId: null, books: [] };
}

/** Container for the Accounts list: loads Accounts, balances and Books. */
export function useAccountsPage(scope: BookScope): AccountsPageData {
  const accounts = useAccounts();
  const summaries = useAccountSummaries();
  const books = useBooks();
  const preselectedId = usePreselectedAccountId();
  const setPrimary = useSetPrimaryAccount();
  const [params, setParams] = useSearchParams();
  const [closingId, setClosingId] = useState<AccountId | null>(null);
  const queries = [accounts, summaries, books];

  // "Unused" means no Account at all uses the code: a code used only outside
  // the Book scope keeps the filter, so the filtered empty state explains it.
  const used = useMemo(
    () =>
      buildAccountCards(accounts.data ?? [], new Map(), baseOptions(ALL_BOOKS_SCOPE)).currencies,
    [accounts.data],
  );
  const currency = chosenCurrency(params.get('currency'), used);
  const setCurrency = useCallback(
    (code: CurrencyCode | null) => {
      setParams(
        (previous) => {
          const next = new URLSearchParams(previous);
          if (code === null) next.delete('currency');
          else next.set('currency', code);
          return next;
        },
        { replace: true },
      );
    },
    [setParams],
  );

  const cards = useMemo(
    () =>
      buildAccountCards(accounts.data ?? [], summaries.data ?? new Map(), {
        ...baseOptions(scope),
        currency,
        preselectedId,
        books: books.data ?? [],
      }),
    [accounts.data, summaries.data, books.data, scope, preselectedId, currency],
  );
  const defaultAccount = accounts.data?.find((a) => a.isDefault);
  const closingAccount = accounts.data?.find((a) => a.id === closingId);

  return {
    ...loadState(queries),
    tooLarge: anyTooLarge([...cards.active, ...cards.closed].map((card) => card.balance)),
    cards,
    books: books.data ?? [],
    defaultAccountName: defaultAccount?.name ?? DEFAULT_ACCOUNT_NAME,
    currency,
    onTapCurrency: (code) => {
      setCurrency(nextCurrencyParam(currency, code));
    },
    onShowAllCurrencies: () => {
      setCurrency(null);
    },
    onMakePrimary: (id: AccountId) => {
      forgetPrimaryMove();
      setPrimary.mutate(id);
    },
    closing:
      closingAccount === undefined
        ? null
        : {
            account: closingAccount,
            balance: summaries.data?.get(closingAccount.id)?.balance ?? 0,
          },
    onCloseAccount: setClosingId,
    onCloseAccountDone: () => {
      setClosingId(null);
    },
  };
}
