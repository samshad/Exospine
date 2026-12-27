import { useAccounts, useAccountSummaries, useMainCurrency, usePreselectedAccountId } from '@/db';
import type { Book, BookScope } from '@/domain';
import { useMemo } from 'react';

import { type BalancesData, buildBalances } from '../model/balances';

/** Container for the Balances strip: null until Accounts and balances have loaded. */
export function useBalances(scope: BookScope, books: readonly Book[]): BalancesData | null {
  const accounts = useAccounts().data;
  const summaries = useAccountSummaries().data;
  const main = useMainCurrency();
  const primaryId = usePreselectedAccountId();
  const mainCurrency = main.data;
  return useMemo(() => {
    if (accounts === undefined || summaries === undefined || mainCurrency === undefined) {
      return null;
    }
    const balances = new Map([...summaries].map(([id, s]) => [id, s.balance]));
    return buildBalances({ accounts, balances, mainCurrency, primaryId, scope, books });
  }, [accounts, summaries, mainCurrency, primaryId, scope, books]);
}
