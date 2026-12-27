import type { LoadStatus } from '@/shared/lib/load-status';
import type { Account, AccountId, Book, CurrencyCode, TotalAmount } from '@/domain';

import type { AccountCards } from './account-cards';

export interface AccountsPageData {
  readonly status: LoadStatus;
  readonly cards: AccountCards;
  readonly books: readonly Book[];
  readonly defaultAccountName: string;
  /** The `?currency=` filter; null shows every currency. */
  readonly currency: CurrencyCode | null;
  readonly retry: () => void;
  /** True when any Account's balance is too large to show. */
  readonly tooLarge: boolean;
  readonly onTapCurrency: (code: CurrencyCode) => void;
  readonly onShowAllCurrencies: () => void;
  readonly onMakePrimary: (id: AccountId) => void;
  /** The Account whose Close confirm is open; null when none. */
  readonly closing: { readonly account: Account; readonly balance: TotalAmount } | null;
  readonly onCloseAccount: (id: AccountId) => void;
  readonly onCloseAccountDone: () => void;
}
