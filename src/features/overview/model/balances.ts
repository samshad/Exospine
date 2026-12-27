import {
  type Account,
  type AccountId,
  balanceTotalsByCurrency,
  type Book,
  type BookScope,
  type CurrencyCode,
  isInBookScope,
  mainCurrencyFirst,
  type TotalAmount,
  viewedBookOf,
} from '@/domain';

export interface BalanceTile {
  currency: CurrencyCode;
  amount: TotalAmount;
  /** "1 active account" / "N active accounts", then " · N closed" when any. */
  countText: string;
  tags: readonly string[];
}

export interface BalancesData {
  tiles: readonly BalanceTile[];
  /** The separate-currencies note; only with 2 or more tiles. */
  showNote: boolean;
  /** Set when there is no tile. */
  emptyText: string | null;
}

export const CURRENCY_NOTE =
  'Separate currencies: Each currency shows its own total and is never mixed together.';

interface BalancesInput {
  accounts: readonly Account[];
  balances: ReadonlyMap<AccountId, TotalAmount>;
  mainCurrency: CurrencyCode | null;
  primaryId: AccountId | null;
  scope: BookScope;
  books: readonly Book[];
}

function countText(active: number, closed: number): string {
  const base = active === 1 ? '1 active account' : `${active.toString()} active accounts`;
  return closed > 0 ? `${base} · ${closed.toString()} closed` : base;
}

/** One tile per currency that has an open Account in the viewed scope. */
export function buildBalances(input: BalancesInput): BalancesData {
  const { scope, books } = input;
  const inScope = input.accounts.filter((a) => isInBookScope(a.defaultBookId, scope));
  const totals = balanceTotalsByCurrency(inScope, input.balances);
  const primary = inScope.find((a) => a.id === input.primaryId);
  const tiles = mainCurrencyFirst(totals, input.mainCurrency).map((total): BalanceTile => {
    const same = inScope.filter((a) => a.currency === total.currency);
    const closed = same.filter((a) => a.isClosed).length;
    const tags = [
      ...(primary?.currency === total.currency ? ['Primary'] : []),
      ...(scope.kind === 'all' ? [] : ['Filtered']),
    ];
    return {
      currency: total.currency,
      amount: total.amount,
      countText: countText(same.length - closed, closed),
      tags,
    };
  });
  const book = viewedBookOf(scope, books);
  const emptyText =
    tiles.length > 0
      ? null
      : book === undefined
        ? 'No active accounts in this view.'
        : `No active accounts in ${book.name}.`;
  return { tiles, showNote: tiles.length >= 2, emptyText };
}
