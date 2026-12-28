import {
  type Account,
  type AccountId,
  argbToCss,
  type Book,
  type BookId,
  type BookScope,
  type CurrencyCode,
  currenciesOfAccounts,
  isInBookScope,
  type TotalAmount,
} from '@/domain';

import { lastFourText } from './last-four';

/** The slice of an Account's stored totals a card shows. */
interface CardSummary {
  readonly balance: TotalAmount;
  readonly entryCount: number;
}

export interface AccountCardData {
  readonly id: AccountId;
  readonly name: string;
  readonly currency: CurrencyCode;
  /** CSS colour for the dot; null when the Account has none. */
  readonly colour: string | null;
  /** "•••• 1234" or "Direct". */
  readonly lastFour: string;
  readonly balance: TotalAmount;
  readonly entryLabel: string;
  readonly isDefault: boolean;
  /** True on the Account new Entries start on. */
  readonly isPrimary: boolean;
  readonly isClosed: boolean;
  /** The Account's business Book, for the Book pill; null for Home or none. */
  readonly bookId: BookId | null;
}

export interface AccountCards {
  readonly active: AccountCardData[];
  readonly closed: AccountCardData[];
  /** Currencies of the Accounts in Book scope, A to Z. */
  readonly currencies: CurrencyCode[];
}

export interface AccountCardOptions {
  currency: CurrencyCode | null;
  scope: BookScope;
  preselectedId: AccountId | null;
  books: readonly Book[];
}

export function entryCountLabel(count: number): string {
  return count === 1 ? '1 recorded entry' : `${String(count)} recorded entries`;
}

function toCard(
  account: Account,
  summary: CardSummary | undefined,
  businessBooks: ReadonlySet<BookId>,
  preselectedId: AccountId | null,
): AccountCardData {
  const bookId = account.defaultBookId;
  return {
    id: account.id,
    name: account.name,
    currency: account.currency,
    colour: account.colour === null ? null : argbToCss(account.colour),
    lastFour: account.last4 === null ? 'Direct' : lastFourText(account.last4),
    balance: summary?.balance ?? 0,
    entryLabel: entryCountLabel(summary?.entryCount ?? 0),
    isDefault: account.isDefault,
    isPrimary: account.id === preselectedId,
    isClosed: account.isClosed,
    bookId: bookId !== null && businessBooks.has(bookId) ? bookId : null,
  };
}

/** Cards for the Accounts list: Book scope first, then the currency filter. */
export function buildAccountCards(
  accounts: readonly Account[],
  summaries: ReadonlyMap<AccountId, CardSummary>,
  options: AccountCardOptions,
): AccountCards {
  const inScope = accounts.filter((a) => isInBookScope(a.defaultBookId, options.scope));
  const currencies = currenciesOfAccounts(inScope);
  const shown = inScope.filter((a) => options.currency === null || a.currency === options.currency);
  const businessBooks = new Set(
    options.books.filter((b) => b.kind === 'business').map((b) => b.id),
  );
  const cards = shown.map((a) =>
    toCard(a, summaries.get(a.id), businessBooks, options.preselectedId),
  );
  return {
    active: cards.filter((c) => !c.isClosed),
    closed: cards.filter((c) => c.isClosed),
    currencies,
  };
}
